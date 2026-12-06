const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { EmbedBuilder } = require('discord.js');
const sharp = require('sharp');

const run = promisify(execFile);

async function render(args, cwd) {
    const { stdout } = await run('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-filter_threads', '1', '-filter_complex_threads', '1',
        ...args, '-frames:v', '1', '-threads', '1', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1',
    ], { cwd, encoding: 'buffer', timeout: 12000, maxBuffer: 8 * 1024 * 1024 });
    return stdout;
}

function gridFilters(images, columns, tileSize, gap, background) {
    const step = tileSize + gap;
    const inputs = images.flatMap(image => ['-threads', '1', '-ignore_loop', '1', '-i', image]);
    const labels = images.map((_, index) => '[tile' + index + ']');
    const tiles = labels.map((label, index) => '[' + index + ':v]scale=' + tileSize + ':' + tileSize +
        ':force_original_aspect_ratio=decrease:flags=neighbor,pad=' + tileSize + ':' + tileSize +
        ':(ow-iw)/2:(oh-ih)/2:color=' + background + ',setsar=1' + label);
    const layout = images.map((_, index) => (index % columns) * step + '_' + Math.floor(index / columns) * step);
    const stack = images.length === 1 ? labels[0] + 'null'
        : labels.join('') + 'xstack=inputs=' + images.length + ':layout=' + layout.join('|') + ':fill=' + background;
    return { inputs, filters: [...tiles, stack + '[grid]'] };
}

async function renderProfileGrid(images) {
    if (!images.length) throw new Error('Cannot render an empty image grid');

    const columns = Math.min(images.length, Math.ceil(Math.sqrt(images.length * (16 / 9))));
    const tileSize = Math.max(1, Math.min(160, Math.floor(2048 / columns) - 2));
    const gap = Math.max(1, Math.round(tileSize * 0.0125));
    const background = '#242a3d';
    const width = columns * (tileSize + gap) + gap;
    const height = Math.ceil(images.length / columns) * (tileSize + gap) + gap;
    const tiles = [];
    const batchSize = 8;
    for (let start = 0; start < images.length; start += batchSize) {
        const batch = await Promise.all(images.slice(start, start + batchSize).map(async (image, offset) => {
            const index = start + offset;
            const input = await sharp(image, { page: 0, pages: 1 })
                .resize(tileSize, tileSize, { fit: 'contain', kernel: 'nearest', background })
                .flatten({ background })
                .png()
                .toBuffer();
            return {
                input,
                left: gap + (index % columns) * (tileSize + gap),
                top: gap + Math.floor(index / columns) * (tileSize + gap),
            };
        }));
        tiles.push(...batch);
    }

    return sharp({ create: { width, height, channels: 3, background } })
        .composite(tiles)
        .png()
        .toBuffer();
}

async function renderGifGrid(images, columns) {
    if (!images.length) throw new Error('Cannot render an empty image grid');
    if (images.length === 1) return fs.readFile(images[0]);

    const { inputs, filters } = gridFilters(images, columns, 72, 2, '0x29303a');
    filters.push(
        '[grid]split[frames][colors]',
        '[colors]palettegen=reserve_transparent=0[palette]',
        '[frames][palette]paletteuse=dither=bayer[gif]',
    );
    const { stdout } = await run('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-filter_complex_threads', '1',
        ...inputs, '-filter_complex', filters.join(';'), '-map', '[gif]',
        '-threads', '1', '-loop', '0', '-f', 'gif', 'pipe:1',
    ], { encoding: 'buffer', timeout: 12000, maxBuffer: 8 * 1024 * 1024 });
    return stdout;
}

async function graphicCard(title, lines, { description, footer, url } = {}) {
    const embed = new EmbedBuilder().setColor(0xe0aa3e).setTitle(title)
        .setDescription(description || lines.join('\n'));
    if (footer) embed.setFooter({ text: footer });
    if (url) embed.setURL(url);
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'solarian-card-'));
    try {
        const cardLines = lines.flatMap(line => line.match(/.{1,68}(?:\s|$)|.{1,68}/gu) || ['']);
        await Promise.all([
            fs.writeFile(path.join(directory, 'title.txt'), title),
            fs.writeFile(path.join(directory, 'rows.txt'), cardLines.join('\n')),
        ]);
        const filter = [
            'drawbox=x=0:y=0:w=iw:h=75:color=0x232a35:t=fill',
            'drawbox=x=0:y=0:w=6:h=ih:color=0xe0aa3e:t=fill',
            'drawtext=textfile=title.txt:expansion=none:x=30:y=22:fontsize=30:fontcolor=0xe0aa3e',
            'drawtext=textfile=rows.txt:expansion=none:x=30:y=99:fontsize=23:line_spacing=12:fontcolor=white',
        ].join(',');
        const attachment = await render([
            '-f', 'lavfi', '-i', 'color=c=0x141821:s=960x' + (126 + cardLines.length * 38),
            '-vf', filter,
        ], directory);
        embed.setImage('attachment://solarian-card.png');
        return { embeds: [embed], files: [{ attachment, name: 'solarian-card.png' }], allowedMentions: { parse: [] } };
    } catch (error) {
        console.error('Could not render Solarian card:', error.message);
        return { embeds: [embed], allowedMentions: { parse: [] } };
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
}

module.exports = { graphicCard, renderGifGrid, renderProfileGrid };
