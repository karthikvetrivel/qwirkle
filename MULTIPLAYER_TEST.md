# Testing Multiplayer UI Updates

## Quick Test (2 minutes)

1. **Start the server:**
   ```bash
   npm run build
   npm run server
   ```

2. **Open two browser windows:**
   - Window 1: http://localhost:3001
   - Window 2: http://localhost:3001 (use Incognito/Private mode)

3. **Window 1 - Create Room:**
   - Click "Create Room"
   - Enter name: "Alice"
   - Click "Create Room"
   - You should see a room code (e.g., "ABCDE")
   - Copy the room code

4. **Window 2 - Join Room:**
   - Click "Join Room"
   - Enter name: "Bob"
   - Enter the room code from Window 1
   - Click "Join"

5. **Check Window 1 - Should Show:**
   - ✅ Bob appears in the player list (if not, BUG!)
   - Both Alice and Bob should show as connected (green dot)

6. **Window 2 - Bob clicks "Ready":**
   - Click the "Ready" button

7. **Check Window 1 - Should Show:**
   - ✅ Bob's status shows "Ready" badge (if not, BUG!)

8. **Window 1 - Alice clicks "Ready" then "Start Game":**
   - Click "Ready"
   - Click "Start Game" (should be enabled now)

9. **Check Both Windows - Should Show:**
   - ✅ Both screens transition to the game board (if not, BUG!)
   - ✅ Game board is visible with initial tiles
   - ✅ One player sees "Your turn" message

## Check Browser Console

Open DevTools (F12) in both windows and check for:
- `[useRoom] Received: ROOM_UPDATED` messages
- `[Lobby] Render:` messages showing updated player state

If you see these console logs but the UI doesn't update, it's a React rendering issue.
If you DON'T see these logs, it's a WebSocket connection issue.

## Common Issues

### Issue 1: "Bob doesn't appear in Alice's window"
**Cause:** New player's WebSocket connects after broadcast sent
**Status:** Fixed with 500ms delay in backend
**Workaround:** Refresh Alice's browser

### Issue 2: "Ready status doesn't update"
**Cause:** Same as above or React not re-rendering
**Debug:** Check console for `[useRoom] Received: ROOM_UPDATED` logs

### Issue 3: "Game doesn't start"
**Cause:** `GAME_STARTED` event not received
**Debug:** Check console for `[useRoom] Received: GAME_STARTED` logs

## Advanced Test (with 3-4 players)

Repeat the above but open 3 or 4 browser windows. All players should see:
- Each new player joining
- Each player's ready status changing
- Game starting for everyone simultaneously

## If Issues Persist

1. **Check Network tab:** Look for WebSocket connection (ws://localhost:3001/ws/rooms/...)
2. **Check Console logs:** Should see room updates
3. **Try hard refresh:** Ctrl+Shift+R (or Cmd+Shift+R on Mac)
4. **Check backend logs:** See server output for broadcasts
5. **Report issue:** Describe which step fails and include console logs
