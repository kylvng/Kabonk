const test = require("node:test");
const assert = require("node:assert/strict");
const { createMathQuestion, checkMathAnswer } = require("../game/math");

test("all operations produce correct whole-number answers at every difficulty", (t) => {
    const numberLimits = { easy: 10, medium: 25, hard: 100, advanced: 500, expert: 1000 };
    for (const tier of Object.keys(numberLimits)) {
        for (let operation = 0; operation < 4; operation++) {
            const values = [operation / 4, 0.9, 0.4];
            const random = t.mock.method(Math, "random", () => values.shift());
            const question = createMathQuestion(tier);
            random.mock.restore();

            const [left, symbol, right] = question.prompt.split(" ");
            const a = Number(left);
            const b = Number(right);
            const expected = {
                "+": () => a + b,
                "−": () => a - b,
                "×": () => a * b,
                "÷": () => a / b
            }[symbol]();
            assert.equal(question.answer, expected);
            assert.ok(Number.isSafeInteger(question.answer));
            assert.ok(question.answer >= 0);
            if (operation < 2) {
                assert.ok(a <= numberLimits[tier]);
                assert.ok(b <= numberLimits[tier]);
            }
            if (symbol === "÷") assert.ok(b > 0);
        }
    }
});

test("later rounds increase question ranges after 50 and 75 correct answers", (t) => {
    for (const [turn, limit] of [[49, 100], [50, 500], [74, 500], [75, 1000], [100, 1000]]) {
        const values = [0, 1 - Number.EPSILON, 1 - Number.EPSILON];
        const random = t.mock.method(Math, "random", () => values.shift());
        assert.deepEqual(createMathQuestion("hard", turn), {
            prompt: `${limit} + ${limit}`,
            answer: limit * 2
        });
        random.mock.restore();
    }
});

test("division supports zero answers without dividing by zero", (t) => {
    const values = [0.99, 0, 0];
    t.mock.method(Math, "random", () => values.shift());
    assert.deepEqual(createMathQuestion(), { prompt: "0 ÷ 1", answer: 0 });
});

test("subtraction stays nonnegative when the first number is smaller", (t) => {
    const values = [0.25, 0, 0.99];
    t.mock.method(Math, "random", () => values.shift());
    assert.deepEqual(createMathQuestion(), { prompt: "10 − 0", answer: 10 });
});

test("accepts whole-number answers including zero and leading zeros", () => {
    assert.deepEqual(checkMathAnswer(" 036 ", 36), { valid: true, word: "36" });
    assert.deepEqual(checkMathAnswer("0", 0), { valid: true, word: "0" });
    assert.equal(checkMathAnswer("37", 36).reason, "wrong-answer");
    assert.equal(checkMathAnswer("   ", 36).reason, "empty");
    for (const input of ["1.5", "36.0", "-1", "1e2", "0x24", "3 + 3", "Infinity", "NaN", "9007199254740992"]) {
        assert.equal(checkMathAnswer(input, 36).reason, "not-whole-number", input);
    }
});
