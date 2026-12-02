'use strict';
const fs = require('fs');
const path = require('path');

// Tiny JSON-file store with debounced, atomic writes.
class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.data = JSON.parse(JSON.stringify(defaults));
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(defaults)) { if (Array.isArray(raw)) this.data = raw; }
      else this.data = Object.assign(this.data, raw);
    } catch (_) { /* first run or unreadable: use defaults */ }
    this._t = null;
  }
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 400);
  }
  flush() {
    clearTimeout(this._t);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('store write failed', this.file, e); }
  }
}

module.exports = { JsonStore };
