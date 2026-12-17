const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const PhotoStorage = require('../build/src/service/photoStorage');
const ImageProcessor = require('../build/src/service/imageProcessor');

// FileChangeSet logs through `console`, so vm tests compile it with the console
// of the service under test.
function loadFileChangeSet(console) {
  const filename = path.resolve(
    __dirname,
    '../build/src/service/fileChangeSet.js',
  );
  const sandbox = { module: { exports: {} }, console };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

module.exports = { loadFileChangeSet, PhotoStorage, ImageProcessor };
