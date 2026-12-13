// This entrypoint stays in the user's installed app.asar. The official launcher,
// its uninstaller and the user's original backup are never replaced at runtime.
'use strict';
const { app } = require('electron');
const path = require('node:path');
const { createUpdater } = require('./plus-signed.cjs');
const updater = createUpdater({
    fs: require('original-fs'),
    dir: path.join(app.getPath('userData'), 'tetrio-ko-v2'),
    config: require('./korean-release.json'),
    embedded: require('node:fs').readFileSync(path.join(__dirname, 'korean-default.bin')),
    fetch: globalThis.fetch,
});
module.exports.register = updater.register;
require(updater.main || './main.js');
if (!app.hasSingleInstanceLock()) updater.cancel();
