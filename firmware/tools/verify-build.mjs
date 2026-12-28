import { verifyBuild } from './build-integrity.mjs';

const args = process.argv.slice(2);
if (args.length !== 1 || args[0].startsWith('-')) {
  console.error('Usage: node firmware/tools/verify-build.mjs BUILD_DIRECTORY');
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(await verifyBuild(args[0]), null, 2));
    console.log('PASS: recorded build checksums match; reference target only, not hardware validation or upload authorization');
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    process.exitCode = 1;
  }
}
