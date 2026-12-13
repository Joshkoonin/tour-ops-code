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
  console.log('  IPCS TourOps — Automated Supplier WhatsApp Setup');
  console.log('==============================================================');
  console.log(`  Firebase Project : ${PROJECT_ID}`);
  console.log('  Targets          : sendScheduledSupplierWhatsApp,');
  console.log('                     supplierWhatsAppAction,');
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
        reject(
          new Error(
            'Input stream closed before receiving an answer. Run "npm run deploy:whatsapp" directly from a Command Prompt window.'
          )
        );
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

        if (ch === '\u0003') {
          process.stdout.write('\n');
          cleanup();
          reject(new Error('Setup cancelled by user.'));
          return;
        }

        if (ch === '\r' || ch === '\n') {
          if (ch === '\n' && i > 0 && chunk[i - 1] === '\r') {
            continue;
          }
          process.stdout.write('\n');
          cleanup();
          resolve(value.trim());
          return;
        }

        if (ch === '\u0008' || ch === '\u007f') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }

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
  console.log('Step 1/4: Checking Firebase sign-in...');
  const loginCheck = runFirebase(runner, ['login:list'], { stdio: 'pipe' });
  const output = `${loginCheck.stdout || ''}\n${loginCheck.stderr || ''}`.toLowerCase();
  const isLoggedIn =
    loginCheck.status === 0 &&
    output.trim().length > 0 &&
    !output.includes('no authorized accounts') &&
    !output.includes('not logged in');

  if (!isLoggedIn) {
    console.log('  Opening Google sign-in for Firebase CLI in your browser...');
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

async function configureWhatsAppSecrets(runner) {
  console.log('');
  console.log('Step 2/4: Configure Meta WhatsApp Cloud API secrets (stored privately on Firebase)...');
  console.log('  Where to find these in Meta for Developers -> Your App -> WhatsApp -> API Setup:');
  console.log('  1. WHATSAPP_ACCESS_TOKEN    : Permanent System User Token (Business Settings -> System Users)');
  console.log('  2. WHATSAPP_PHONE_NUMBER_ID : The numeric Phone Number ID (not your +972 display phone)');
  console.log('  Note: If you already saved both secrets earlier, you can answer "n".');
  console.log('');

  const shouldEnterSecrets = await askYesNo(
    'Enter/update WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID now?',
    true
  );

  if (!shouldEnterSecrets) {
    console.log('  Skipping secret entry (using values already stored in Firebase).');
    return;
  }

  let accessToken = await promptRequiredSecret('  Enter Meta Permanent Token (WHATSAPP_ACCESS_TOKEN)');
  let phoneNumberId = await promptRequiredSecret(
    '  Enter Meta Phone Number ID (WHATSAPP_PHONE_NUMBER_ID)'
  );

  const setSecretViaTempFile = async (secretName, secretValue) => {
    const tempFile = path.join(
      os.tmpdir(),
      `ipcs-${secretName.toLowerCase()}-${process.pid}-${Date.now()}.tmp`
    );
    fs.writeFileSync(tempFile, secretValue, { encoding: 'utf8', mode: 0o600 });
    try {
      return await runFirebaseCapture(runner, [
        'functions:secrets:set',
        secretName,
        '--data-file',
        tempFile,
        '--force',
        '--project',
        PROJECT_ID,
      ]);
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
    console.log('  Saving WHATSAPP_ACCESS_TOKEN to Firebase Secret Manager...');
    const tokenRes = await setSecretViaTempFile('WHATSAPP_ACCESS_TOKEN', accessToken);
    const tokenOk =
      tokenRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(tokenRes, /Created a new secret version|Set secret/i);
    if (!tokenOk) {
      throw new Error('Failed to save WHATSAPP_ACCESS_TOKEN to Firebase.');
    }

    console.log('  Saving WHATSAPP_PHONE_NUMBER_ID to Firebase Secret Manager...');
    const phoneRes = await setSecretViaTempFile('WHATSAPP_PHONE_NUMBER_ID', phoneNumberId);
    const phoneOk =
      phoneRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(phoneRes, /Created a new secret version|Set secret/i);
    if (!phoneOk) {
      throw new Error('Failed to save WHATSAPP_PHONE_NUMBER_ID to Firebase.');
    }
  } finally {
    accessToken = '';
    phoneNumberId = '';
  }

  console.log('  Both WhatsApp secrets saved securely on Firebase.');
}

function installAndBuild() {
  console.log('');
  console.log('Step 3/4: Installing dependencies and building frontend + Cloud Functions...');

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
    fnInstall = runCommand('npm', [
      '--prefix',
      'functions',
      'install',
      '--install-strategy=nested',
      '--no-audit',
      '--no-fund',
    ]);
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
    'functions:sendScheduledSupplierWhatsApp,functions:supplierWhatsAppAction,firestore:rules,hosting';

  console.log('');
  console.log(`Step 4/4: Deploying ${deployOnlyTarget} to "${PROJECT_ID}"...`);
  const deployRes = await runFirebaseCapture(runner, [
    'deploy',
    '--only',
    deployOnlyTarget,
    '--project',
    PROJECT_ID,
    '--force',
  ]);
  const deployOk =
    deployRes.status === 0 ||
    isWindowsLibuvTeardownAfterSuccess(deployRes, /Deploy complete!/i);

  if (!deployOk) {
    throw new Error(
      `Firebase deploy did not complete. Verify project "${PROJECT_ID}" is on the Blaze plan and try running "npm run deploy:whatsapp" again.`
    );
  }
}

async function main() {
  printHeader();
  if (IS_WINDOWS && ROOT_DIR.includes('&')) {
    throw new Error(
      `Your folder path contains "&":\n  ${ROOT_DIR}\nWindows Command Prompt breaks build and Firebase scripts when a folder name includes "&". Rename the folder (for example to "ipcs-tourops") and run "npm run deploy:whatsapp" again.`
    );
  }
  const runner = resolveFirebaseRunner();
  console.log(`Using CLI: ${runner.label}`);
  console.log('');

  await ensureFirebaseSignIn(runner);
  await configureWhatsAppSecrets(runner);
  installAndBuild();
  await deployToFirebase(runner);

  console.log('');
  console.log('==============================================================');
  console.log('  Done! Automated Supplier WhatsApp functions are deployed.');
  console.log(`  App URL: https://${PROJECT_ID}.web.app`);
  console.log('');
  console.log('  IMPORTANT (one-time browser access command if org policy blocks CORS):');
  console.log('  Run this once in Google Cloud Shell:');
  console.log(
    `    gcloud run services update supplierwhatsappaction --region=us-central1 --project=${PROJECT_ID} --no-invoker-iam-check`
  );
  console.log('');
  console.log('  Next inside TourOps:');
  console.log('  Open Suppliers -> Reminders, click "Check Meta API", and send a test');
  console.log('  message in Test Mode before enabling Daily Auto-Send for Live Suppliers.');
  console.log('==============================================================');
  console.log('');
}

main().catch((err) => {
  console.error('');
  console.error(`Setup stopped: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
