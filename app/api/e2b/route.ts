import { NextRequest, NextResponse } from 'next/server';
import { Sandbox } from '@e2b/sdk';

const E2B_API_KEY = process.env.E2B_API_KEY || 'e2b_7dcec89562d8675e20e4365b6bb55fefca4903ec';

export async function POST(req: NextRequest) {
  const { action, code, command, files, filePath, url } = await req.json();

  if (!E2B_API_KEY) {
    return NextResponse.json({ success: false, error: 'E2B API key tidak ditemukan' }, { status: 400 });
  }

  let sandbox: any = null;

  try {
    const template = action === 'scrape_puppeteer' ? 'browser' : 'base';
    
    sandbox = await Sandbox.create({
      apiKey: E2B_API_KEY,
      template,
      timeoutMs: 300000,
    });

    let result: any = {};

    switch (action) {
      case 'run_code':
        if (files && files.length > 0) {
          for (const f of files) {
            await sandbox.filesystem.write(f.path, f.content);
          }
        }

        let runCommand = command;
        if (!runCommand && files && files.length > 0) {
          const mainFile = files[0];
          if (mainFile.path.endsWith('.py')) runCommand = `python3 ${mainFile.path}`;
          else if (mainFile.path.endsWith('.js') || mainFile.path.endsWith('.ts')) runCommand = `node ${mainFile.path}`;
          else runCommand = `node ${mainFile.path}`;
        }

        const exec = await sandbox.commands.run(runCommand || 'node -e "console.log(\\'Hello\\')"');
        result = {
          success: true,
          type: 'run_code',
          output: exec.stdout || exec.stderr,
          exitCode: exec.exitCode,
          sandboxId: sandbox.id,
        };
        break;

      case 'install':
        const installCmd = await sandbox.commands.run(`npm install ${command}`);
        result = {
          success: true,
          type: 'install',
          output: installCmd.stdout,
          sandboxId: sandbox.id,
        };
        break;

      case 'scrape':
        await sandbox.commands.run('npm install axios cheerio');
        const scrapeCode = `
const axios = require('axios');
const cheerio = require('cheerio');
(async () => {
  try {
    const { data } = await axios.get('${command}');
    const $ = cheerio.load(data);
    console.log('Title:', $('title').text());
    console.log('H1:', $('h1').first().text());
    console.log('Links:', $('a').length);
  } catch(e) { console.error(e.message); }
})();
        `;
        await sandbox.filesystem.write('scrape.js', scrapeCode);
        const scrapeResult = await sandbox.commands.run('node scrape.js');
        result = { success: true, type: 'scrape', output: scrapeResult.stdout, sandboxId: sandbox.id };
        break;

      case 'scrape_puppeteer':
        await sandbox.commands.run('npm install puppeteer');
        const puppeteerCode = `
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('${command}', { waitUntil: 'networkidle2' });
  const title = await page.title();
  const h1 = await page.$eval('h1', el => el.innerText).catch(() => 'No H1');
  const links = await page.$$eval('a', as => as.map(a => a.href));
  console.log('Title:', title);
  console.log('H1:', h1);
  console.log('Links found:', links.length);
  await browser.close();
})();
        `;
        await sandbox.filesystem.write('scrape-puppeteer.js', puppeteerCode);
        const pupResult = await sandbox.commands.run('node scrape-puppeteer.js');
        result = { success: true, type: 'scrape_puppeteer', output: pupResult.stdout, sandboxId: sandbox.id };
        break;

      case 'sniff':
        await sandbox.commands.run('npm install puppeteer');
        const sniffCode = `
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  
  const requests = [];
  const responses = [];

  page.on('request', request => {
    requests.push({
      url: request.url(),
      method: request.method(),
      headers: request.headers()
    });
  });

  page.on('response', response => {
    responses.push({
      url: response.url(),
      status: response.status(),
      headers: response.headers()
    });
  });

  await page.goto('${command}', { waitUntil: 'networkidle2' });
  
  console.log('=== NETWORK SNIFF RESULT ===');
  console.log('Total Requests:', requests.length);
  console.log('Total Responses:', responses.length);
  console.log('Requests:', JSON.stringify(requests.slice(0, 10), null, 2));
  console.log('Responses:', JSON.stringify(responses.slice(0, 10), null, 2));
  
  await browser.close();
})();
        `;
        await sandbox.filesystem.write('sniff.js', sniffCode);
        const sniffResult = await sandbox.commands.run('node sniff.js');
        result = { success: true, type: 'sniff', output: sniffResult.stdout, sandboxId: sandbox.id };
        break;

      case 'read_file':
        const content = await sandbox.filesystem.read(filePath || 'index.js');
        result = { success: true, type: 'read_file', content, sandboxId: sandbox.id };
        break;

      case 'list_files':
        const dir = await sandbox.filesystem.list('/');
        result = { success: true, type: 'list_files', files: dir, sandboxId: sandbox.id };
        break;

      default:
        result = { success: true, type: 'create', output: `Sandbox created: ${sandbox.id}`, sandboxId: sandbox.id };
    }

    return NextResponse.json(result);

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  } finally {
    if (sandbox) await sandbox.kill();
  }
}
