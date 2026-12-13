#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const PROJECT_ID = 'tour-flowpro-ipcs';
const REGION = 'us-central1';
const IS_WINDOWS = process.platform === 'win32';
const ROOT_DIR = process.cwd();

function printHeader() {
  console.log('');
  console.log('==============================================================');
  console.log('  IPCS TourOps — Google Workspace Gmail Integration Setup');
  console.log('==============================================================');
  console.log(`  Firebase Project : ${PROJECT_ID}`);
  console.log(`  Region           : ${REGION}`);
  console.log('  Targets          : functions:gmailOAuthCallback,');
  console.log('                     functions:gmailAction,');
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
            'Input stream closed before receiving an answer. Run "npm run deploy:gmail" directly from a PowerShell or Command Prompt window.'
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
  console.log('Step 1/4: Checking Firebase CLI sign-in...');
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
        `Unable to access Firebase project "${PROJECT_ID}". Confirm josh@pizazzisrael.com has Editor/Owner access on "${PROJECT_ID}".`
      );
    }
  }
  console.log(`  Connected cleanly to Firebase project "${PROJECT_ID}".`);
}

async function setSecretViaTempFile(runner, secretName, secretValue) {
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
}

async function configureGmailSecrets(runner) {
  console.log('');
  console.log('Step 2/4: Configure Google Secret Manager secrets for Gmail OAuth...');
  console.log('  Required secrets on tour-flowpro-ipcs:');
  console.log('  1. GMAIL_OAUTH_CLIENT_ID      : Dedicated Gmail OAuth 2.0 Web Client ID');
  console.log('  2. GMAIL_OAUTH_CLIENT_SECRET  : Dedicated Gmail OAuth 2.0 Web Client Secret');
  console.log('  3. GMAIL_TOKEN_ENCRYPTION_KEY : 64-character hex AES-256-GCM encryption key');
  console.log('  Note: If you already set all three secrets earlier, answer "n".');
  console.log('');

  const shouldEnterSecrets = await askYesNo(
    'Enter/update Gmail OAuth & encryption secrets now?',
    true
  );

  if (!shouldEnterSecrets) {
    console.log('  Skipping secret entry (using values already stored in Google Secret Manager).');
    return;
  }

  let clientId = await promptRequiredSecret('  Enter GMAIL_OAUTH_CLIENT_ID');
  let clientSecret = await promptRequiredSecret('  Enter GMAIL_OAUTH_CLIENT_SECRET');

  const autoGenKey = await askYesNo(
    '  Auto-generate a new random 64-character hex GMAIL_TOKEN_ENCRYPTION_KEY? (Choose "n" if you already have one)',
    true
  );

  let encryptionKey = '';
  if (autoGenKey) {
    encryptionKey = crypto.randomBytes(32).toString('hex');
    console.log('  Generated cryptographically strong 256-bit AES-GCM key (not printed to console).');
  } else {
    while (true) {
      encryptionKey = await promptRequiredSecret(
        '  Enter GMAIL_TOKEN_ENCRYPTION_KEY (64 hex chars or 32-byte base64)'
      );
      const isHex64 = /^[0-9a-fA-F]{64}$/.test(encryptionKey);
      const isB64_32 = Buffer.from(encryptionKey, 'base64').length === 32;
      if (isHex64 || isB64_32) break;
      console.log('  Key must be exactly 64 hex characters or a base64-encoded 32-byte key.');
    }
  }

  try {
    console.log('  Saving GMAIL_OAUTH_CLIENT_ID to Google Secret Manager...');
    const idRes = await setSecretViaTempFile(runner, 'GMAIL_OAUTH_CLIENT_ID', clientId);
    const idOk =
      idRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(idRes, /Created a new secret version|Set secret/i);
    if (!idOk) {
      throw new Error('Failed to save GMAIL_OAUTH_CLIENT_ID.');
    }

    console.log('  Saving GMAIL_OAUTH_CLIENT_SECRET to Google Secret Manager...');
    const secRes = await setSecretViaTempFile(runner, 'GMAIL_OAUTH_CLIENT_SECRET', clientSecret);
    const secOk =
      secRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(secRes, /Created a new secret version|Set secret/i);
    if (!secOk) {
      throw new Error('Failed to save GMAIL_OAUTH_CLIENT_SECRET.');
    }

    console.log('  Saving GMAIL_TOKEN_ENCRYPTION_KEY to Google Secret Manager...');
    const keyRes = await setSecretViaTempFile(runner, 'GMAIL_TOKEN_ENCRYPTION_KEY', encryptionKey);
    const keyOk =
      keyRes.status === 0 ||
      isWindowsLibuvTeardownAfterSuccess(keyRes, /Created a new secret version|Set secret/i);
    if (!keyOk) {
      throw new Error('Failed to save GMAIL_TOKEN_ENCRYPTION_KEY.');
    }
  } finally {
    clientId = '';
    clientSecret = '';
    encryptionKey = '';
  }

  console.log('  All three Gmail secrets saved securely in Google Secret Manager.');
}

function installAndBuild() {
  console.log('');
  console.log('Step 3/4: Installing dependencies and building frontend + Cloud Functions...');

  let rootInstall = runCommand('npm', ['install', '--no-audit', '--no-fund']);
  if (rootInstall.status !== 0) {
    console.log('  Retrying root dependency install with --legacy-peer-deps...');
    rootInstall = runCommand('npm', ['install', '--legacy-peer-deps', '--no-audit', '--no-fund']);
  }
  if (rootInstall.status !== 0) {
    throw new Error('Root npm install failed.');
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
    'functions:gmailOAuthCallback,functions:gmailAction,firestore:rules,hosting';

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
      `Firebase deploy did not complete. Verify project "${PROJECT_ID}" is on the Blaze plan and Gmail API + Secret Manager API are enabled, then retry "npm run deploy:gmail".`
    );
  }
}

async function main() {
  printHeader();
  if (IS_WINDOWS && ROOT_DIR.includes('&')) {
    throw new Error(
      `Your folder path contains "&":\n  ${ROOT_DIR}\nWindows Command Prompt breaks build and Firebase scripts when a folder name includes "&". Rename the folder and run "npm run deploy:gmail" again.`
    );
  }
  const runner = resolveFirebaseRunner();
  console.log(`Using CLI: ${runner.label}`);
  console.log('');

  await ensureFirebaseSignIn(runner);
  await configureGmailSecrets(runner);
  installAndBuild();
  await deployToFirebase(runner);

  console.log('');
  console.log('==============================================================');
  console.log('  Done! Gmail Phase 1 functions, rules, and hosting deployed.');
  console.log(`  App URL      : https://${PROJECT_ID}.web.app`);
  console.log(`  OAuth Callback: https://${PROJECT_ID}.web.app/api/gmail/oauth/callback`);
  console.log('');
  console.log('  IMPORTANT (one-time commands if GCP org policy blocks invoker access):');
  console.log(`    gcloud run services update gmailoauthcallback --region=${REGION} --project=${PROJECT_ID} --no-invoker-iam-check`);
  console.log(`    gcloud run services update gmailaction --region=${REGION} --project=${PROJECT_ID} --no-invoker-iam-check`);
  console.log('');
  console.log('  Next inside TourOps 360:');
  console.log('  1. Sign in with josh@pizazzisrael.com or hagar@pizazzisrael.com');
  console.log('  2. Open Settings -> Connect My Gmail Account');
  console.log('  3. Save your individual email signature and open Communications (Gmail)');
  console.log('==============================================================');
  console.log('');
}

main().catch((err) => {
  console.error('');
  console.error(`Setup stopped: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
