#!/bin/bash

# Test if UI updates work when players join

echo "Starting server in background..."
npm run server > /tmp/qwirkle-server.log 2>&1 &
SERVER_PID=$!
sleep 3

echo "
=== Manual Test Instructions ===

1. Open browser at http://localhost:3001
2. Click 'Create Room' and create a 2-player room as 'Alice'
3. Copy the room code
4. Open ANOTHER browser window (or incognito)
5. Click 'Join Room' and join with code + name 'Bob'
6. Check if Alice's screen shows Bob joining (should see Bob in player list)
7. As Bob, click 'Ready'
8. Check if Alice's screen shows Bob is ready
9. As Alice, click 'Ready' then 'Start Game'
10. Check if both screens transition to game view

Expected: All changes should appear on both screens immediately
If not: Screen doesn't update → bug confirmed

Press Ctrl+C when done testing
"

# Keep server running
wait $SERVER_PID
