const fs = require('node:fs');
const path = require('node:path');

function loadCommands(directory = path.join(__dirname, '../commands')) {
    const commands = new Map();
    function visit(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const filename = path.join(dir, entry.name);
            if (entry.isDirectory()) visit(filename);
            else if (entry.name.endsWith('.js')) {
                for (const command of [require(filename)].flat()) {
                    const name = command.data.name;
                    if (commands.has(name)) throw new Error(`Duplicate command: ${name}`);
                    commands.set(name, command);
                }
            }
        }
    }
    visit(directory);
    return commands;
}

function resolvePrefix(commands, input) {
    const text = input.trim();
    const [name, ...args] = text.split(/\s+/);
    const key = name.toLowerCase();
    if (args.length) {
        for (const command of commands.values()) {
            if (command.aliases?.includes(text.toLowerCase())) return { command, args: [] };
        }
    }
    const direct = commands.get(key);
    if (direct) return { command: direct, args };

    for (const command of commands.values()) {
        if (command.aliases?.includes(key)) return { command, args };
        if (command.aliases?.includes(text.toLowerCase())) return { command, args: [] };
        const match = command.prefixPattern?.exec(text);
        if (match) return { command, args: match.slice(1) };
    }
    return null;
}

module.exports = { loadCommands, resolvePrefix };
