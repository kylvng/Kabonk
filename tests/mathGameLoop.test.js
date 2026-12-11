const test = require("node:test");
const assert = require("node:assert/strict");
const { games, startGame, submitWord } = require("../game/gameLoop");

function startMathGame(t) {
    t.mock.method(Math, "random", () => 0);
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
    const events = [];
    const io = {
        to: () => ({
            emit: (event, data) => events.push({ event, data: JSON.parse(JSON.stringify(data)) })
        })
    };
    const room = {
        code: "MATH",
        gameMode: "math",
        status: "playing",
        players: [{ id: "alice", name: "Alice" }, { id: "bob", name: "Bob" }]
    };
    t.after(() => games.delete(room.code));
    startGame(io, room);
    return { io, room, events };
}

test("Math uses the shared turn loop and allows repeated numeric answers", (t) => {
    const { io, room, events } = startMathGame(t);
    assert.equal(events[0].data.prompt, "0 + 0");
    assert.equal(games.get(room.code).pool, null);

    submitWord(io, room, "bob", "0");
    assert.equal(games.get(room.code).turnCount, 0);
    submitWord(io, room, "alice", "1");
    assert.equal(events.at(-1).data.reason, "wrong-answer");
    assert.equal(games.get(room.code).activeId, "alice");

    submitWord(io, room, "alice", "0");
    submitWord(io, room, "bob", "0");
    assert.equal(events.filter(({ event }) => event === "word-accepted").length, 2);
    assert.equal(games.get(room.code).activeId, "alice");
    assert.equal(games.get(room.code).usedWords.size, 0);
});

test("Math keeps questions after explosions and ends when only one player has hearts", (t) => {
    const { room, events } = startMathGame(t);
    t.mock.timers.tick(8000);
    assert.deepEqual(games.get(room.code).hearts, { alice: 1, bob: 2 });
    assert.equal(games.get(room.code).activeId, "bob");
    assert.equal(games.get(room.code).prompt, "0 + 0");
    t.mock.timers.tick(8000);
    t.mock.timers.tick(8000);
    const result = events.find(({ event }) => event === "game-over");
    assert.equal(result.data.winnerName, "Bob");
    assert.equal(room.status, "lobby");
    assert.equal(games.has(room.code), false);
});
