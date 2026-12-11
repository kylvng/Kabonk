const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../db");
const store = require("../db/roomStore");

test("room saves include the selected mode and default legacy rooms to Word Bomb", (t) => {
    const writes = [];
    t.mock.method(db, "write", (sql, values) => writes.push({ sql, values }));
    store.saveRoom({ code: "MATH", hostId: "alice", status: "lobby", gameMode: "math", players: [] });
    assert.match(writes[0].sql, /game_mode/);
    assert.deepEqual(writes[0].values, ["MATH", "alice", "lobby", "math"]);
    store.saveRoom({ code: "WORD", hostId: "bob", status: "lobby", players: [] });
    assert.equal(writes[2].values[3], "word");
});

test("room restores retain Math and support old rooms without a mode", async (t) => {
    t.mock.method(db, "flush", async () => {});
    t.mock.method(db, "query", async (sql) => ({
        rows: sql.includes("FROM rooms") ? [
            { code: "MATH", host_id: "alice", status: "lobby", game_mode: "math" },
            { code: "WORD", host_id: "bob", status: "lobby" }
        ] : []
    }));
    const rooms = await store.loadRooms();
    assert.equal(rooms[0].gameMode, "math");
    assert.equal(rooms[1].gameMode, "word");
});
