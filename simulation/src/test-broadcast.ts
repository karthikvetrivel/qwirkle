/**
 * Test that WebSocket broadcasts work correctly
 */

import http from 'http';
import WebSocket from 'ws';

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function httpPost(url: string, body: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const parsedUrl = new URL(url);
    const req = http.request({
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': data.length },
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch { reject(new Error(body)); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function testBroadcast() {
  const baseUrl = 'http://localhost:3001';

  console.log('Testing WebSocket broadcast behavior...\n');

  // Create room as Alice
  console.log('1. Alice creates room...');
  const createRes = await httpPost(`${baseUrl}/api/rooms`, {
    name: 'Alice',
    maxPlayers: 3
  });
  const roomCode = createRes.roomCode;
  console.log(`   Room code: ${roomCode}`);

  // Connect Alice via WebSocket
  console.log('2. Alice connects WebSocket...');
  const aliceWs = new WebSocket(
    `ws://localhost:3001/ws/rooms/${roomCode}?playerId=${createRes.playerId}&token=${createRes.playerToken}`
  );

  let aliceMessages: any[] = [];
  let bobMessages: any[] = [];

  aliceWs.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    aliceMessages.push(msg);
    console.log(`   [Alice WS] ${msg.type}`);
  });

  await new Promise((resolve, reject) => {
    aliceWs.once('open', resolve);
    aliceWs.once('error', reject);
    setTimeout(() => reject(new Error('Alice WS timeout')), 5000);
  });
  await sleep(200);

  // Bob joins via REST
  console.log('3. Bob joins via REST...');
  const joinRes = await httpPost(`${baseUrl}/api/rooms/${roomCode}/join`, {
    name: 'Bob'
  });
  await sleep(300); // Wait for broadcast

  // Check if Alice received ROOM_UPDATED
  const aliceGotUpdate = aliceMessages.some(m =>
    m.type === 'ROOM_UPDATED' &&
    m.room.players.some((p: any) => p.name === 'Bob')
  );

  console.log(`4. Did Alice receive ROOM_UPDATED with Bob? ${aliceGotUpdate ? 'YES' : 'NO'}`);
  if (!aliceGotUpdate) {
    console.log('   Alice messages:', aliceMessages.map(m => m.type));
    console.log('   ❌ FAIL: Alice did not receive Bob joining update\n');
    process.exit(1);
  }

  // Connect Bob via WebSocket
  console.log('5. Bob connects WebSocket...');
  const bobWs = new WebSocket(
    `ws://localhost:3001/ws/rooms/${roomCode}?playerId=${joinRes.playerId}&token=${joinRes.playerToken}`
  );

  bobWs.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    bobMessages.push(msg);
    console.log(`   [Bob WS] ${msg.type}`);
  });

  await new Promise((resolve, reject) => {
    bobWs.once('open', resolve);
    bobWs.once('error', reject);
    setTimeout(() => reject(new Error('Bob WS timeout')), 5000);
  });
  await sleep(200);

  // Bob sets ready
  console.log('6. Bob sets ready...');
  aliceMessages = []; // Clear
  bobWs.send(JSON.stringify({ type: 'SET_READY', ready: true }));
  await sleep(300);

  // Check if Alice received Bob's ready status
  const aliceGotReady = aliceMessages.some(m =>
    m.type === 'ROOM_UPDATED' &&
    m.room.players.some((p: any) => p.name === 'Bob' && p.ready === true)
  );

  console.log(`7. Did Alice receive Bob's ready status? ${aliceGotReady ? 'YES' : 'NO'}`);
  if (!aliceGotReady) {
    console.log('   Alice messages:', aliceMessages.map(m => m.type));
    console.log('   ❌ FAIL: Alice did not receive Bob ready update\n');
    process.exit(1);
  }

  // Alice and Bob both ready
  console.log('8. Alice sets ready...');
  aliceWs.send(JSON.stringify({ type: 'SET_READY', ready: true }));
  await sleep(200);

  // Alice starts game
  console.log('9. Alice starts game...');
  bobMessages = [];
  aliceMessages = [];
  aliceWs.send(JSON.stringify({ type: 'START_GAME' }));
  await sleep(400);

  // Check if Bob received GAME_STARTED
  const bobGotStart = bobMessages.some(m => m.type === 'GAME_STARTED');

  console.log(`10. Did Bob receive GAME_STARTED? ${bobGotStart ? 'YES' : 'NO'}`);
  if (!bobGotStart) {
    console.log('   Bob messages:', bobMessages.map(m => m.type));
    console.log('   ❌ FAIL: Bob did not receive game start\n');
    process.exit(1);
  }

  aliceWs.close();
  bobWs.close();

  console.log('\n✅ All broadcast tests PASSED\n');
  process.exit(0);
}

testBroadcast().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
