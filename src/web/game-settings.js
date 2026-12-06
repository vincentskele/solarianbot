const { readFile, mkdir, writeFile, rename } = require('node:fs/promises');
const path = require('node:path');

function createGameSettings(filename) {
  let queue = Promise.resolve();
  async function read() {
    try { return JSON.parse(await readFile(filename, 'utf8')); }
    catch (error) {
      if (error.code === 'ENOENT') return { defaultRoom: 0, hiddenRooms: [] };
      throw error;
    }
  }
  function save(settings) {
    const operation = queue.then(async () => {
      await mkdir(path.dirname(filename), { recursive: true });
      await writeFile(filename + '.tmp', JSON.stringify(settings), { mode: 0o600 });
      await rename(filename + '.tmp', filename);
      return settings;
    });
    queue = operation.catch(() => {});
    return operation;
  }
  return { read, save };
}
module.exports = { createGameSettings };
