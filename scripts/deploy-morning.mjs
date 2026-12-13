#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const PROJECT_ID = 'tour-flowpro-ipcs';
const IS_WINDOWS = process.platform === 'win32';
const ROOT_DIR = process.cwd();

function printHeader() {
  console.log('');
  console.log('==============================================================');
  console.log('  IPCS TourOps — Morning Accounting & Issuing Setup');
  console.log('==============================================================');
  console.log(`  Firebase Project : ${PROJECT_ID}`);
  console.log('  Targets          : testMorningConnection, morningAccountingAction,');
  console.log('                     firestore:rules, hosting');
  console.log('==============================================================');
  console.log('');
}

function quoteWinArg(arg) {
  const s = String(arg);
  if (s.length === 0) return '""';
  if (/[\s"&|<>^()%]/.test(s)) {
    return `"${s.replace(/"/g, '\\"')}"`;
  }
  return s;
}

function runCommand(command, args, options = {}) {
  const childEnv = {
    ...process.env,
    NODE_NO_WARNINGS: '1',
    ...(options.env || {}),
  };

  const stdioConfig = options.stdio ?? ['ignore', 'inherit', 'inherit'];

  let result;
  if (IS_WINDOWS) {
    const cmdLine = [command, ...args].map(quoteWinArg).join(' ');
    result = spawnSync('cmd.exe', ['/d', '/s', '/c', `"${cmdLine}"`], {
      cwd: options.cwd || ROOT_DIR,
      stdio: stdioConfig,
      input: options.input,
      encoding: 'utf8',
      env: childEnv,
      windowsVerbatimArguments: true,
    });
  } else {
    result = spawnSync(command, args, {
      cwd: options.cwd || ROOT_DIR,
      stdio: stdioConfig,
      input: options.input,
      encoding: 'utf8',
      env: childEnv,
    });
  }

  if (result.error) {
    throw new Error(`Failed to run "${command}": ${result.error.message}`);
  }
  return result;
}

function runCommandCapture(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const childEnv = {
      ...process.env,
      NODE_NO_WARNINGS: '1',
      ...(options.env || {}),
    };

    const child = IS_WINDOWS
      ? spawn('cmd.exe', ['/d', '/s', '/c', `"${[command, ...args].map(quoteWinArg).join(' ')}"`], {
          cwd: options.cwd || ROOT_DIR,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: childEnv,
          windowsVerbatimArguments: true,
        })
      : spawn(command, args, {
          cwd: options.cwd || ROOT_DIR,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: childEnv,
        });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      process.stdout.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderr += text;
      process.stderr.write(chunk);
    });
    child.on('error', (err) => {
      reject(new Error(`Failed to run "${command}": ${err.message}`));
    });
    child.on('close', (code) => {
      resolve({ status: code ?? 1, stdout, stderr });
    });
  });
}

function resolveFirebaseRunner() {
  const probe = runCommand('firebase', ['--version'], { stdio: 'pipe' });
  if (probe.status === 0) {
    return {
      cmd: 'firebase',
      prefixArgs: [],
      label: `firebase (${(probe.stdout || '').trim() || 'global'})`,
    };
  }
  console.log('Global Firebase CLI not found. Using npx firebase-tools automatically...');
  return {
    cmd: 'npx',
    prefixArgs: ['--yes', 'firebase-tools'],
    label: 'npx firebase-tools',
  };
}

function runFirebase(runner, args, options = {}) {
  return runCommand(runner.cmd, [...runner.prefixArgs, ...args], options);
}

function runFirebaseCapture(runner, args, options = {}) {
  return runCommandCapture(runner.cmd, [...runner.prefixArgs, ...args], options);
}

function isWindowsLibuvTeardownAfterSuccess(result, successRegex) {
  const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
  return (
    successRegex.test(combined) &&
    (combined.includes('UV_HANDLE_CLOSING') || combined.includes('src\\win\\async.c'))
  );
}

function readLineSafe(promptText) {
  return new Promise((resolve, reject) => {
    process.stdin.resume();
    let settled = false;
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.on('close', () => {
      if (!settled) {
        settled = true;
        reject(new Error('Input stream closed before receiving an answer. Run "npm run deploy:morning" directly from a Command Prompt window.'));
      }
    });
    rl.question(promptText, (answer) => {
      if (!settled) {
        settled = true;
        rl.close();
        resolve(answer);
      }
    });
  });
}

async function askYesNo(question, defaultYes = true) {
  const suffix = defaultYes ? ' [Y/n]: ' : ' [y/N]: ';
  const answer = await readLineSafe(`${question}${suffix}`);
  const trimmed = answer.trim().toLowerCase();
  if (!trimmed) {
    return defaultYes;
  }
  return trimmed === 'y' || trimmed === 'yes';
}

async function askChoice(question, defaultChoice = '1') {
  const answer = await readLineSafe(`${question} [${defaultChoice}]: `);
  const trimmed = answer.trim();
  return trimmed || defaultChoice;
}

function promptSecretMasked(promptLabel) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      rl.question(`${promptLabel}: `, (answer) => {
        rl.close();
        resolve(answer.replace(/[\r\n]/g, '').trim());
      });
      return;
    }

    process.stdout.write(`${promptLabel}: `);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');

    let value = '';

    const cleanup = () => {
      stdin.removeListener('data', onData);
      if (stdin.isTTY) {
        stdin.setRawMode(wasRaw);
      }
      stdin.pause();
    };

    const onData = (chunk) => {
      for (let i = 0; i < chunk.length; i += 1) {
        const ch = chunk[i];

        // Ctrl+C
        if (ch === '\u0003') {
          process.stdout.write('\n');
          cleanup();
          reject(new Error('Setup cancelled by user.'));
          return;
        }

        // Enter / Return
        if (ch === '\r' || ch === '\n') {
          // Ignore trailing \n immediately after \r during paste
          if (ch === '\n' && i > 0 && chunk[i - 1] === '\r') {
            continue;
          }
          process.stdout.write('\n');
          cleanup();
          resolve(value.trim());
          return;
        }

        // Backspace / Delete
        if (ch === '\u0008' || ch === '\u007f') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }

        // Ignore other ASCII control characters
        const code = ch.charCodeAt(0);
        if (code < 32) {
          continue;
        }

        value += ch;
        process.stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function promptRequiredSecret(label) {
  while (true) {
    const val = await promptSecretMasked(label);
    if (val.length > 0) {
      return val;
    }
    console.log('  Value cannot be empty. Please paste or type the value and press Enter.');
  }
}

async function ensureFirebaseSignIn(runner) {
  console.log('Step 1/5: Checking Firebase sign-in...');
  const loginCheck = runFirebase(runner, ['login:list'], { stdio: 'pipe' });
  const output = `${loginCheck.stdout || ''}\n${loginCheck.stderr || ''}`.toLowerCase();
  const isLoggedIn =
    loginCheck.status === 0 &&
    output.trim().length > 0 &&
    !output.includes('no authorized accounts') &&
    !output.includes('not logged in');

  if (!isLoggedIn) {
    console.log('  Opening Google sign-in for Firebase CLI in your browser...');
    // Ignore Windows libuv UV_HANDLE_CLOSING exit crash after login succeeds; verify via `firebase use` next.
    runFirebase(runner, ['login'], { stdio: 'inherit' });
  } else {
    console.log('  Firebase CLI session found.');
  }

  console.log(`  Selecting Firebase project "${PROJECT_ID}"...`);
  const useRes = await runFirebaseCapture(runner, ['use', PROJECT_ID]);
  const useOk =
    useRes.status === 0 ||
    isWindowsLibuvTeardownAfterSuccess(useRes, /Now using project/i);

  if (!useOk) {
    console.log('  Current session needs fresh Google authentication. Opening browser sign-in...');
    runFirebase(runner, ['login', '--reauth'], { stdio: 'inherit' });

    const retryUse = await runFirebaseCapture(runner, ['use', PROJECT_ID]);
    const retryOk =
      retryUse.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(retryUse, /Now using project/i);
    if (!retryOk) {
      throw new Error(
        `Unable to access Firebase project "${PROJECT_ID}". Confirm your Google account (josh@pizazzisrael.com) has Editor/Owner access on "${PROJECT_ID}".`
      );
    }
  }
  console.log(`  Connected cleanly to Firebase project "${PROJECT_ID}".`);
}

async function configureEnvironment() {
  console.log('');
  console.log('Step 2/5: Choose Morning environment...');
  console.log('  [1] Sandbox (sandbox.d.greeninvoice.co.il) — Safe testing without real tax docs');
  console.log('  [2] Production (api.greeninvoice.co.il) — Live IPCS Holdings Limited issuing');
  const choice = await askChoice('  Select environment (1 for Sandbox, 2 for Live Production)', '2');
  const envMode = choice === '1' || choice.toLowerCase() === 'sandbox' ? 'sandbox' : 'production';

  const fnEnvPath = path.join(ROOT_DIR, 'functions', '.env');
  fs.writeFileSync(fnEnvPath, `MORNING_API_ENV=${envMode}\n`, 'utf8');
  console.log(`  Configured Cloud Functions MORNING_API_ENV=${envMode}`);
  return envMode;
}

async function configureSecrets(runner, envMode) {
  console.log('');
  console.log(`Step 3/5: Configure Morning ${envMode} secrets (stored privately on Firebase)...`);
  console.log('  Tip: Generate keys inside your Morning account under');
  console.log('  Personal Area -> Developer Tools -> API Keys. Input is hidden as * characters.');
  console.log('  Note: If you already saved keys for this environment earlier, you can answer "n".');
  console.log('');

  const shouldEnterSecrets = await askYesNo(
    'Enter/update MORNING_API_KEY and MORNING_API_SECRET now?',
    true
  );

  if (!shouldEnterSecrets) {
    console.log('  Skipping secret entry (using values already stored in Firebase).');
    return;
  }

  let apiKey = await promptRequiredSecret(`  Enter Morning (${envMode}) Client ID (MORNING_API_KEY)`);
  let apiSecret = await promptRequiredSecret(`  Enter Morning (${envMode}) Client Secret (MORNING_API_SECRET)`);

  const setSecretViaTempFile = async (secretName, secretValue) => {
    const tempFile = path.join(
      os.tmpdir(),
      `ipcs-${secretName.toLowerCase()}-${process.pid}-${Date.now()}.tmp`
    );
    fs.writeFileSync(tempFile, secretValue, { encoding: 'utf8', mode: 0o600 });
    try {
      return await runFirebaseCapture(
        runner,
        ['functions:secrets:set', secretName, '--data-file', tempFile, '--force', '--project', PROJECT_ID]
      );
    } finally {
      try {
        fs.writeFileSync(tempFile, '0'.repeat(Math.max(16, secretValue.length)), 'utf8');
      } catch {
        // ignore wipe failure
      }
      try {
        fs.unlinkSync(tempFile);
      } catch {
        // ignore cleanup failure
      }
    }
  };

  try {
    console.log('  Saving MORNING_API_KEY to Firebase Secret Manager...');
    const keyRes = await setSecretViaTempFile('MORNING_API_KEY', apiKey);
    const keyOk =
      keyRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(keyRes, /Created a new secret version|Set secret/i);
    if (!keyOk) {
      throw new Error('Failed to save MORNING_API_KEY to Firebase.');
    }

    console.log('  Saving MORNING_API_SECRET to Firebase Secret Manager...');
    const secRes = await setSecretViaTempFile('MORNING_API_SECRET', apiSecret);
    const secOk =
      secRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(secRes, /Created a new secret version|Set secret/i);
    if (!secOk) {
      throw new Error('Failed to save MORNING_API_SECRET to Firebase.');
    }
  } finally {
    apiKey = '';
    apiSecret = '';
  }

  console.log('  Both Morning secrets saved securely on Firebase.');
}

function installAndBuild() {
  console.log('');
  console.log('Step 4/5: Installing dependencies and building frontend + Cloud Functions...');

  if (!fs.existsSync(path.join(ROOT_DIR, 'node_modules'))) {
    console.log('  Installing root app dependencies...');
    let rootInstall = runCommand('npm', ['install', '--no-audit', '--no-fund']);
    if (rootInstall.status !== 0) {
      console.log('  Retrying root dependency install with --legacy-peer-deps...');
      rootInstall = runCommand('npm', ['install', '--legacy-peer-deps', '--no-audit', '--no-fund']);
    }
    if (rootInstall.status !== 0) {
      throw new Error('Root npm install failed.');
    }
  }

  console.log('  Installing Cloud Functions dependencies...');
  let fnInstall = runCommand('npm', ['--prefix', 'functions', 'install', '--no-audit', '--no-fund']);
  if (fnInstall.status !== 0) {
    fnInstall = runCommand(
      'npm',
      ['--prefix', 'functions', 'install', '--install-strategy=nested', '--no-audit', '--no-fund']
    );
  }
  if (fnInstall.status !== 0) {
    throw new Error('Functions npm install failed.');
  }

  console.log('  Building frontend bundle...');
  const viteBin = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const webBuild = fs.existsSync(viteBin)
    ? spawnSync(process.execPath, [viteBin, 'build'], {
        cwd: ROOT_DIR,
        stdio: ['ignore', 'inherit', 'inherit'],
        env: { ...process.env, NODE_NO_WARNINGS: '1' },
      })
    : runCommand('npm', ['run', 'build']);
  if (webBuild.error || webBuild.status !== 0) {
    throw new Error('Frontend build (npm run build) failed.');
  }

  console.log('  Building Cloud Functions...');
  const tscBin = path.join(ROOT_DIR, 'functions', 'node_modules', 'typescript', 'bin', 'tsc');
  const fnBuild = fs.existsSync(tscBin)
    ? spawnSync(process.execPath, [tscBin], {
        cwd: path.join(ROOT_DIR, 'functions'),
        stdio: ['ignore', 'inherit', 'inherit'],
        env: { ...process.env, NODE_NO_WARNINGS: '1' },
      })
    : runCommand('npm', ['--prefix', 'functions', 'run', 'build']);
  if (fnBuild.error || fnBuild.status !== 0) {
    throw new Error('Cloud Functions build failed.');
  }
}

async function deployToFirebase(runner) {
  const deployOnlyTarget =
    'functions:testMorningConnection,functions:morningAccountingAction,firestore:rules,hosting';

  console.log('');
  console.log(
    `Step 5/5: Deploying ${deployOnlyTarget} to "${PROJECT_ID}"...`
  );
  const deployRes = await runFirebaseCapture(
    runner,
    ['deploy', '--only', deployOnlyTarget, '--project', PROJECT_ID, '--force']
  );
  const deployOk =
    deployRes.status === 0 ||
    isWindowsLibuvTeardownAfterSuccess(deployRes, /Deploy complete!/i);

  if (!deployOk) {
    throw new Error(
      `Firebase deploy did not complete. If this is the first Cloud Function on "${PROJECT_ID}", verify the project is on the Blaze plan in Firebase Console and try running "npm run deploy:morning" again.`
    );
  }
}

async function main() {
  printHeader();
  if (IS_WINDOWS && ROOT_DIR.includes('&')) {
    throw new Error(
      `Your folder path contains "&":\n  ${ROOT_DIR}\nWindows Command Prompt breaks build and Firebase scripts when a folder name includes "&". Rename the folder (for example to "ipcs-tourops") and run "npm run deploy:morning" again.`
    );
  }
  const runner = resolveFirebaseRunner();
  console.log(`Using CLI: ${runner.label}`);
  console.log('');

  await ensureFirebaseSignIn(runner);
  const envMode = await configureEnvironment();
  await configureSecrets(runner, envMode);
  installAndBuild();
  await deployToFirebase(runner);

  console.log('');
  console.log('==============================================================');
  console.log(`  Done! Morning (${envMode}) integration is deployed.`);
  console.log(`  App URL: https://${PROJECT_ID}.web.app`);
  console.log('  Next: Sign in with your authorised IPCS Google account,');
  console.log('  open "Morning Accounting", and click "Verify Connection & Workflows".');
  console.log('==============================================================');
  console.log('');
}

main().catch((err) => {
  console.error('');
  console.error(`Setup stopped: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
