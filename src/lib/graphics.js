const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { EmbedBuilder } = require('discord.js');

const run = promisify(execFile);

async function render(args, cwd) {
    const { stdout } = await run('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-filter_threads', '1', '-filter_complex_threads', '1',
        ...args, '-frames:v', '1', '-threads', '1', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1',
    ], { cwd, encoding: 'buffer', timeout: 12000, maxBuffer: 8 * 1024 * 1024 });
    return stdout;
}

async function renderGrid(images, options = {}) {
    if (!images.length) throw new Error('Cannot render an empty image grid');
    const columns = Math.min(images.length, options.columns || Math.ceil(Math.sqrt(images.length)));
    const rows = Math.ceil(images.length / columns);
    const size = options.tileSize || 168;
    const gap = options.gap ?? 12;
    const padding = options.padding ?? 6;
    const frame = options.frame ?? 0;
    const step = size + gap;
    const width = padding * 2 + columns * size + (columns - 1) * gap;
    const height = padding * 2 + rows * size + (rows - 1) * gap;
    const inputs = images.flatMap(image => image
        ? ['-threads', '1', '-i', image]
        : ['-f', 'lavfi', '-i', 'color=c=0x29303a:s=' + size + 'x' + size]);
    const tiles = images.map((_, i) => '[' + i + ':v]scale=' + size + ':' + size +
        ':force_original_aspect_ratio=decrease:flags=neighbor,pad=' + size + ':' + size +
        ':(ow-iw)/2:(oh-ih)/2:color=0x29303a,setsar=1[t' + i + ']');
    const background = images.length + ':v';
    let previous = background;
    for (let i = 0; i < images.length; i++) {
        const x = padding + i % columns * step;
        const y = padding + Math.floor(i / columns) * step;
        tiles.push('[' + previous + '][t' + i + ']overlay=' + x + ':' + y + ':shortest=1[g' + i + ']');
        previous = 'g' + i;
    }
    if (frame) {
        tiles.push('[' + previous + ']drawbox=x=0:y=0:w=iw:h=ih:color=0xef9147:t=' + frame + '[framed]');
        previous = 'framed';
    }
    return render([
        ...inputs, '-f', 'lavfi', '-i', 'color=c=0x141821:s=' + width + 'x' + height,
        '-filter_complex', tiles.join(';'), '-map', '[' + previous + ']',
    ]);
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

module.exports = { graphicCard, renderGrid };
