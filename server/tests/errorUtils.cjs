const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const AppError = require('../build/src/utils/appError');

// Loads the compiled error helpers in a sandbox so their console.error goes to
// the caller's capture, the same way controllers are loaded in the tests.
function loadErrorUtil(name, testConsole) {
  const filename = path.resolve(__dirname, `../build/src/utils/${name}.js`);
  const sandbox = {
    module: { exports: {} },
    console: testConsole,
    require(request) {
      if (request === './appError') {
        return AppError;
      }
      if (request === './sendHttpError') {
        return loadErrorUtil('sendHttpError', testConsole);
      }
      throw new Error(`Unexpected require: ${request}`);
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

module.exports = { loadErrorUtil };
