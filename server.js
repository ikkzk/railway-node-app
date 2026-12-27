const http = require('http');
const net = require('net');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const UUID = (process.env.UUID || '').toLowerCase();
const NODE_US = process.env.NODE_US || '';
const NODE_SG = process.env.NODE_SG || '';

function uuidToBytes(u) {
  return Buffer.from(u.replace(/-/g, ''), 'hex');
}

function nodeLink(host, name) {
  return `vless://${UUID}@${host}:443?encryption=none&security=tls&sni=${host}&type=ws&host=${host}&path=%2Fws#${encodeURIComponent(name)}`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  } else if (url.pathname === '/sub') {
    const links = [];
    if (NODE_US) links.push(nodeLink(NODE_US, '美国加利福尼亚机房'));
    if (NODE_SG) links.push(nodeLink(NODE_SG, '新加坡机房'));
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(Buffer.from(links.join('\n')).toString('base64'));
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let target = null;
  let headerParsed = false;
  let pending = Buffer.alloc(0);

  ws.on('message', (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (headerParsed) {
      if (target && !target.destroyed) target.write(buf);
      return;
    }
    pending = Buffer.concat([pending, buf]);
    // VLESS header: version(1) uuid(16) addonLen(1) addon command(1) port(2) addrType(1) addr
    if (pending.length < 22) return;
    const version = pending[0];
    const uuid = pending.subarray(1, 17);
    if (!UUID || !uuid.equals(uuidToBytes(UUID))) { ws.close(); return; }
    const addonLen = pending[17];
    let offset = 18 + addonLen;
    if (pending.length < offset + 4) return;
    const command = pending[offset]; offset += 1;
    if (command !== 1) { ws.close(); return; } // TCP only
    const port = pending.readUInt16BE(offset); offset += 2;
    const addrType = pending[offset]; offset += 1;
    let host;
    if (addrType === 1) {
      if (pending.length < offset + 4) return;
      host = [...pending.subarray(offset, offset + 4)].join('.'); offset += 4;
    } else if (addrType === 2) {
      if (pending.length < offset + 1) return;
      const len = pending[offset]; offset += 1;
      if (pending.length < offset + len) return;
      host = pending.subarray(offset, offset + len).toString(); offset += len;
    } else if (addrType === 3) {
      if (pending.length < offset + 16) return;
      const parts = [];
      for (let i = 0; i < 16; i += 2) parts.push(pending.readUInt16BE(offset + i).toString(16));
      host = parts.join(':'); offset += 16;
    } else { ws.close(); return; }

    headerParsed = true;
    const firstPayload = pending.subarray(offset);
    pending = Buffer.alloc(0);

    target = net.connect(port, host, () => {
      ws.send(Buffer.from([version, 0]));
      if (firstPayload.length) target.write(firstPayload);
    });
    target.on('data', (chunk) => { if (ws.readyState === ws.OPEN) ws.send(chunk); });
    target.on('error', () => { try { ws.close(); } catch {} });
    target.on('close', () => { try { ws.close(); } catch {} });
  });

  ws.on('close', () => { if (target) target.destroy(); });
  ws.on('error', () => { if (target) target.destroy(); });
});

server.listen(PORT, () => console.log(`listening on ${PORT}`));
