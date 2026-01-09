const WORD_LENGTH = 5;
const MAX_ATTEMPTS = 6;

// Word source: try to load the repository word list so all players see the same
// to the inline list if the fetch fails or is blocked.
let WORDS = [
  'apple','bread','chair','dream','earth','fruit','ghost','house','judge','knife',
  'light','money','night','ocean','party','quiet','river','sound','testy','unity'
];
const WORD_SOURCE_URLS = [
  // relative path from `web/index.html` to the repo `words/` folder
  '../words/words-5.txt',
  '/words/words-5.txt',
  // public online fallback
  'https://raw.githubusercontent.com/charlesreid1/five-letter-words/master/sgb-words.txt'
];

async function loadWordsFromOnline() {
  for (const url of WORD_SOURCE_URLS) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      const list = text.split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(s => /^[a-z]{5}$/.test(s));
      if (list.length > 0) {
        WORDS = list;
        console.info(`Loaded ${list.length} words from ${url}`);
        return;
      }
    } catch (err) {
      console.info(`Could not load words from ${url}: ${err.message}`);
      // try next source
    }
  }
  console.warn('Using built-in fallback word list. To ensure everyone sees the same daily word, host `words/words-5.txt` in the repo.');
}

function getTodayIndex() {
  const epoch = Date.UTC(2022, 0, 1);
  const now = new Date();
  const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysSinceEpoch = Math.floor((todayUTC - epoch) / 86400000);
  return ((daysSinceEpoch % WORDS.length) + WORDS.length) % WORDS.length;
}

function setDailyIndicator() {
  if (!indicator) return;
  const idx = getTodayIndex();
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  indicator.textContent = `Daily word for ${y}-${m}-${d} — #${idx + 1}/${WORDS.length} (deterministic)`;
}

let answer = '';
let attempts = 0;
const board = document.getElementById('board');
const input = document.getElementById('guess-input');
const guessBtn = document.getElementById('guess-btn');
const newBtn = document.getElementById('new-btn');
const msg = document.getElementById('message');
const keyboard = document.getElementById('keyboard');
const indicator = document.getElementById('daily-indicator');
const shareBtn = document.getElementById('share-btn');
const shareOutput = document.getElementById('share-output');

// Key states: letter -> 'correct' | 'present' | 'absent'
const keyStates = {};
const feedbackHistory = []; // array of feedback arrays per attempt

function pickAnswer() {
  // If a specific word or index is provided via URL params (for testing), use it.
  const params = new URLSearchParams(window.location.search);
  const overrideWord = params.get('word');
  const overrideIndex = params.get('index');
  if (overrideWord && /^[a-z]{5}$/i.test(overrideWord)) return overrideWord.toLowerCase();

  if (overrideIndex && /^[0-9]+$/.test(overrideIndex)) {
    const i = parseInt(overrideIndex, 10) % WORDS.length;
    return WORDS[i].toLowerCase();
  }

  // Deterministic daily selection: compute days since epoch and pick by index.
  // Use UTC date so all players in different timezones get the same day.
  const epoch = Date.UTC(2022, 0, 1); // 2022-01-01 UTC
  const now = new Date();
  const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysSinceEpoch = Math.floor((todayUTC - epoch) / 86400000);
  const idx = ((daysSinceEpoch % WORDS.length) + WORDS.length) % WORDS.length;
  return WORDS[idx].toLowerCase();
}

function resetGame() {
  answer = pickAnswer();
  attempts = 0;
  board.innerHTML = '';
  msg.textContent = '';
  input.value = '';
  input.disabled = false;
  guessBtn.disabled = false;
  renderEmptyGrid();
  clearKeys();
  renderKeyboard();
  feedbackHistory.length = 0;
  if (shareOutput) shareOutput.textContent = '';
  setDailyIndicator();
}

function renderEmptyGrid() {
  board.style.gridTemplateRows = `repeat(${MAX_ATTEMPTS}, 1fr)`;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const row = document.createElement('div');
    row.className = 'row';
    for (let j = 0; j < WORD_LENGTH; j++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      row.appendChild(cell);
    }
    board.appendChild(row);
  }
}

function evaluateGuess(guess, solution) {
  guess = guess.toLowerCase();
  const res = Array(WORD_LENGTH).fill('absent');
  const solutionLetters = solution.split('');

  // First pass: correct positions
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === solutionLetters[i]) {
      res[i] = 'correct';
      solutionLetters[i] = null; // mark used
    }
  }

  // Second pass: present but wrong spot
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (res[i] === 'correct') continue;
    const idx = solutionLetters.indexOf(guess[i]);
    if (idx !== -1) {
      res[i] = 'present';
      solutionLetters[idx] = null;
    }
  }
  return res;
}

function applyRow(attemptIndex, guess, feedback) {
  const row = board.children[attemptIndex];
  for (let i = 0; i < WORD_LENGTH; i++) {
    const cell = row.children[i];
    cell.textContent = guess[i] ? guess[i].toUpperCase() : '';
    cell.classList.remove('correct','present','absent');
    cell.classList.add(feedback[i]);
  }
  // Update keyboard state for letters in this guess
  for (let i = 0; i < WORD_LENGTH; i++) {
    const letter = guess[i];
    updateKeyState(letter, feedback[i]);
  }
  renderKeyboard();
  // store feedback for sharing
  feedbackHistory.push(feedback.slice());
}

function onGuess() {
  const guess = input.value.trim().toLowerCase();
  if (guess.length !== WORD_LENGTH) {
    msg.textContent = `Please enter a ${WORD_LENGTH}-letter word.`;
    return;
  }
  attempts++;
  const feedback = evaluateGuess(guess, answer);
  applyRow(attempts - 1, guess, feedback);

  if (feedback.every(s => s === 'correct')) {
    msg.textContent = `You win! The word was ${answer.toUpperCase()}.`;
    endGame();
    return;
  }

  if (attempts >= MAX_ATTEMPTS) {
    msg.textContent = `Out of attempts — the word was ${answer.toUpperCase()}.`;
    endGame();
    return;
  }

  input.value = '';
  msg.textContent = '';
}

function endGame() {
  input.disabled = true;
  guessBtn.disabled = true;
  // prepare share output automatically when game ends
  const title = feedbackHistory.every(row => row.every(r => r === 'correct')) ? `${attempts}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`;
  const shareText = generateShareText(title);
  if (shareOutput) shareOutput.textContent = shareText;
}

function feedbackToEmoji(state) {
  if (state === 'correct') return '🟩';
  if (state === 'present') return '🟨';
  return '⬜';
}

function generateShareText(title) {
  // header
  const header = `Wordlish ${title}`;
  const rows = feedbackHistory.map(row => row.map(feedbackToEmoji).join(''));
  return `${header}\n${rows.join('\n')}`;
}

async function copyShareToClipboard() {
  const title = feedbackHistory.every(row => row.every(r => r === 'correct')) ? `${attempts}/${MAX_ATTEMPTS}` : `${attempts >= MAX_ATTEMPTS ? 'X' : attempts}/${MAX_ATTEMPTS}`;
  const text = generateShareText(title);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (shareOutput) {
      shareOutput.textContent = 'Copied to clipboard!\n' + text;
      shareOutput.classList.add('copied');
      setTimeout(() => shareOutput.classList.remove('copied'), 2500);
    }
  } catch (err) {
    if (shareOutput) shareOutput.textContent = 'Copy failed — here is the score:\n' + text;
  }
}

function priorityState(oldState, newState) {
  const order = { 'correct': 3, 'present': 2, 'absent': 1, undefined: 0 };
  return order[newState] > order[oldState] ? newState : oldState;
}

function updateKeyState(letter, state) {
  if (!letter) return;
  const upper = letter.toLowerCase();
  keyStates[upper] = priorityState(keyStates[upper], state);
}

function clearKeys() {
  for (const k in keyStates) delete keyStates[k];
}

function renderKeyboard() {
  if (!keyboard) return;
  keyboard.innerHTML = '';
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  rows.forEach((r, idx) => {
    const row = document.createElement('div');
    row.className = 'key-row';
    // Add left spacer for middle rows
    if (idx === 2) {
      // add Enter key on left
      const enter = document.createElement('div');
      enter.className = 'key wide';
      enter.textContent = 'Enter';
      enter.dataset.key = 'Enter';
      row.appendChild(enter);
    }
    for (const ch of r) {
      const k = document.createElement('div');
      k.className = 'key';
      const state = keyStates[ch];
      if (state) k.classList.add(state);
      k.textContent = ch.toUpperCase();
      k.dataset.key = ch;
      row.appendChild(k);
    }
    if (idx === 2) {
      const back = document.createElement('div');
      back.className = 'key wide';
      back.textContent = 'Back';
      back.dataset.key = 'Backspace';
      row.appendChild(back);
    }
    keyboard.appendChild(row);
  });
}

// Allow clicking keyboard keys to type / submit
if (keyboard) {
  keyboard.addEventListener('click', (e) => {
    const el = e.target.closest('[data-key]');
    if (!el) return;
    const k = el.dataset.key;
    if (k === 'Enter') return onGuess();
    if (k === 'Backspace') {
      input.value = input.value.slice(0, -1);
      return;
    }
    if (input.value.length < WORD_LENGTH) {
      input.value = (input.value + k).slice(0, WORD_LENGTH);
    }
  });
}

if (shareBtn) {
  shareBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    if (feedbackHistory.length === 0) {
      if (shareOutput) shareOutput.textContent = 'No guesses yet to share.';
      return;
    }
    const title = feedbackHistory.every(row => row.every(r => r === 'correct')) ? `${attempts}/${MAX_ATTEMPTS}` : `${attempts >= MAX_ATTEMPTS ? 'X' : attempts}/${MAX_ATTEMPTS}`;
    const text = generateShareText(title);

    // Prefer native Web Share API on mobile
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Wordlish', text, url: window.location.href });
        if (shareOutput) {
          shareOutput.textContent = 'Shared successfully.';
          shareOutput.classList.add('copied');
          setTimeout(() => shareOutput.classList.remove('copied'), 2000);
        }
        return;
      } catch (err) {
        // user cancelled or share failed — fall back
      }
    }

    // Fallback: offer messaging-app deep links and copy-to-clipboard
    const encoded = encodeURIComponent(text + '\n' + window.location.href);
    const wa = `https://wa.me/?text=${encoded}`;
    const tg = `https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(text)}`;
    const sms = `sms:?&body=${encoded}`;
    if (shareOutput) {
      shareOutput.innerHTML = `Share via: <a href="${wa}" target="_blank" rel="noopener">WhatsApp</a> · <a href="${tg}" target="_blank" rel="noopener">Telegram</a> · <a href="${sms}">SMS</a> · <a id="copy-link" href="#">Copy text</a>`;
      const copyLink = document.getElementById('copy-link');
      if (copyLink) {
        copyLink.addEventListener('click', (ev) => { ev.preventDefault(); copyShareToClipboard(); });
      }
    }
  });
}

// Event listeners
guessBtn.addEventListener('click', onGuess);
newBtn.addEventListener('click', resetGame);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') onGuess();
});

// Start: attempt to load online words, then start the game. If loading fails,
// fallback local `WORDS` will be used.
loadWordsFromOnline().then(() => {
  setDailyIndicator();
  resetGame();
});
