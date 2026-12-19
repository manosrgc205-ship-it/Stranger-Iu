'use strict';

const socket = io();

const landingView = document.getElementById('landingView');
const chatView = document.getElementById('chatView');
const onlineCount = document.getElementById('onlineCount');
const ageCheck = document.getElementById('ageCheck');
const startButton = document.getElementById('startButton');
const languageSelect = document.getElementById('languageSelect');
const chatStatus = document.getElementById('chatStatus');
const chatSubStatus = document.getElementById('chatSubStatus');
const messages = document.getElementById('messages');
const typingIndicator = document.getElementById('typingIndicator');
const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');
const sendButton = document.getElementById('sendButton');
const nextButton = document.getElementById('nextButton');
const endButton = document.getElementById('endButton');
const reportButton = document.getElementById('reportButton');

let matched = false;
let nextConfirmTimer = null;
let typingTimer = null;

function setComposerEnabled(enabled) {
  messageInput.disabled = !enabled;
  sendButton.disabled = !enabled;
  reportButton.disabled = !enabled;
  if (enabled) messageInput.focus();
}

function setStatus(title, subtitle) {
  chatStatus.textContent = title;
  chatSubStatus.textContent = subtitle;
}

function scrollToBottom() {
  messages.scrollTop = messages.scrollHeight;
}

function addMessage(text, kind) {
  const bubble = document.createElement('div');
  bubble.className = `message ${kind}`;
  bubble.textContent = text; // textContent prevents HTML/script injection
  messages.appendChild(bubble);
  scrollToBottom();
}

function clearChat() {
  messages.replaceChildren();
  typingIndicator.hidden = true;
}

function findPartner() {
  matched = false;
  clearChat();
  setComposerEnabled(false);
  setStatus('Finding a stranger…', 'Matching you with someone online.');
  addMessage('Looking for a stranger…', 'system');
  socket.emit('find-partner', { language: languageSelect.value });
}

ageCheck.addEventListener('change', () => {
  startButton.disabled = !ageCheck.checked;
});

startButton.addEventListener('click', () => {
  if (!ageCheck.checked) return;
  landingView.hidden = true;
  chatView.hidden = false;
  findPartner();
});

messageForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!matched || !text) return;

  socket.emit('message', { text });
  socket.emit('typing', false);
  messageInput.value = '';
  messageInput.focus();
});

messageInput.addEventListener('input', () => {
  if (!matched) return;
  socket.emit('typing', messageInput.value.length > 0);
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => socket.emit('typing', false), 1200);
});

nextButton.addEventListener('click', () => {
  // Two-step Next, so a conversation is not lost by one accidental tap.
  if (!nextButton.classList.contains('confirming')) {
    nextButton.classList.add('confirming');
    nextButton.textContent = 'Sure?';
    nextConfirmTimer = setTimeout(() => {
      nextButton.classList.remove('confirming');
      nextButton.textContent = 'Next';
    }, 3000);
    return;
  }

  clearTimeout(nextConfirmTimer);
  nextButton.classList.remove('confirming');
  nextButton.textContent = 'Next';
  findPartner();
});

endButton.addEventListener('click', () => {
  socket.emit('leave-chat');
  matched = false;
  setComposerEnabled(false);
  chatView.hidden = true;
  landingView.hidden = false;
});

reportButton.addEventListener('click', () => {
  if (!matched) return;
  if (!window.confirm('Report this stranger and end the chat?')) return;
  socket.emit('report-partner');
});

socket.on('online-count', (count) => {
  onlineCount.textContent = String(count);
});

socket.on('waiting', () => {
  setStatus('Finding a stranger…', 'You are in the queue. Keep this tab open.');
});

socket.on('matched', () => {
  matched = true;
  clearChat();
  setStatus('Connected', 'You are chatting with a stranger. Say hello!');
  addMessage('Connected. Be kind, and do not share personal information.', 'system');
  setComposerEnabled(true);
});

socket.on('message', ({ text }) => {
  typingIndicator.hidden = true;
  addMessage(text, 'stranger');
});

socket.on('message-sent', ({ text }) => {
  addMessage(text, 'me');
});

socket.on('typing', (isTyping) => {
  typingIndicator.hidden = !isTyping;
  if (isTyping) scrollToBottom();
});

socket.on('partner-left', () => {
  matched = false;
  typingIndicator.hidden = true;
  setComposerEnabled(false);
  setStatus('Stranger left', 'Tap Next to find someone new.');
  addMessage('The stranger disconnected.', 'system');
});

socket.on('report-received', () => {
  matched = false;
  typingIndicator.hidden = true;
  setComposerEnabled(false);
  setStatus('Report received', 'Thank you. Tap Next to find someone new.');
  addMessage('You reported the stranger and the chat ended.', 'system');
});

socket.on('system-warning', (text) => addMessage(text, 'system'));

socket.on('blocked', ({ message }) => {
  matched = false;
  setComposerEnabled(false);
  setStatus('Temporarily blocked', message);
  addMessage(message, 'system');
});

socket.on('disconnect', () => {
  matched = false;
  setComposerEnabled(false);
  if (!chatView.hidden) {
    setStatus('Connection lost', 'Trying to reconnect…');
    addMessage('Connection lost. Trying to reconnect…', 'system');
  }
});

socket.on('connect', () => {
  if (!chatView.hidden && !matched) {
    setStatus('Reconnected', 'Tap Next to find a stranger.');
  }
});
