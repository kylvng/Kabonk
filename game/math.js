const LEVELS = {
    easy: { number: 10, factor: 5 },
    medium: { number: 25, factor: 10 },
    hard: { number: 100, factor: 12 },
    advanced: { number: 500, factor: 25 },
    expert: { number: 1000, factor: 50 }
};

function randomWhole(max) {
    return Math.floor(Math.random() * (max + 1));
}

function createMathQuestion(tier = "easy", correctAnswers = 0) {
    let limits = LEVELS[tier] || LEVELS.easy;
    if (correctAnswers >= 75) {
        limits = LEVELS.expert;
    } else if (correctAnswers >= 50) {
        limits = LEVELS.advanced;
    }
    const operation = randomWhole(3);
    const max = operation < 2 ? limits.number : limits.factor;
    const first = randomWhole(max);
    const second = randomWhole(max);

    switch (operation) {
        case 0:
            return { prompt: `${first} + ${second}`, answer: first + second };
        case 1: {
            const larger = Math.max(first, second);
            const smaller = Math.min(first, second);
            return { prompt: `${larger} − ${smaller}`, answer: larger - smaller };
        }
        case 2:
            return { prompt: `${first} × ${second}`, answer: first * second };
        case 3: {
            // Construct division from its answer so it always divides exactly.
            const divisor = Math.max(1, second);
            return { prompt: `${first * divisor} ÷ ${divisor}`, answer: first };
        }
    }
}

function checkMathAnswer(input, answer) {
    const text = typeof input === "string" ? input.trim() : "";
    if (!text) return { valid: false, reason: "empty" };

    const number = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(number)) {
        return { valid: false, reason: "not-whole-number" };
    }
    if (number !== answer) return { valid: false, reason: "wrong-answer" };

    // Match checkWord's result shape for the shared turn and result events.
    return { valid: true, word: String(number) };
}

module.exports = { createMathQuestion, checkMathAnswer };
