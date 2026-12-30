// API calls are proxied through the backend
const url = '/api/news?q=';


let currentArticle = null;
const savedMap = {};
let debounceTimer;


window.addEventListener('load', () => fetchNews('India'));


async function fetchNews(query) {
  const container = document.getElementById('card-container');

  container.innerHTML = `
    <div class="loading-state">
      <div class="spinner"></div>
      <span>Fetching latest news…</span>
    </div>`;

  try {
    const res = await fetch(`${url}${encodeURIComponent(query)}`);
    const data = await res.json();

    if (!data.articles || data.articles.length === 0) {
      container.innerHTML = `
        <div class="loading-state">
          <span style="font-size:32px">🔍</span>
          <span>No results found for "<strong>${query}</strong>"</span>
        </div>`;
      return;
    }

    bindData(data.articles);

  } catch (err) {
    container.innerHTML = `
      <div class="loading-state">
        <span style="font-size:32px">⚠️</span>
        <span>Could not fetch news. Check your connection.</span>
      </div>`;
  }
}


async function bindData(articles) {
  const container = document.getElementById('card-container');
  const template = document.getElementById('template-news-card');

  container.innerHTML = '';

  let staggerIndex = 0;
  for (const article of articles) {
    if (!article.urlToImage) continue;

    const clone = template.content.cloneNode(true);

    const card = clone.querySelector('.card');
    const img = clone.querySelector('#news-img');
    const title = clone.querySelector('#news-title');
    const source = clone.querySelector('#news-source');
    const desc = clone.querySelector('#news-desc');

    const favBtn = clone.querySelector('.fav-btn');
    const checkBtn = clone.querySelector('.ai-check-btn');
    const summaryBtn = clone.querySelector('.summary-btn');
    const chatBtn = clone.querySelector('.chat-btn');

    img.src = article.urlToImage;
    img.onerror = () => { img.closest('.card-img-wrap') && (img.closest('.card-img-wrap').style.display='none'); };
    title.innerText = article.title;
    desc.innerText = article.description || 'No description available.';
    source.innerText = article.source.name;

    // Stagger delay for scroll-driven animation
    card.style.setProperty('--stagger', staggerIndex * 80);
    staggerIndex++;

    card.addEventListener('click', () => {
      window.open(article.url, '_blank');
    });


    favBtn.onclick = async (e) => {
      e.stopPropagation();

      const articleUrl = article.url;

      if (savedMap[articleUrl]) {
        await fetch('/favorites/remove', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: articleUrl })
        });

        favBtn.innerText = '⭐ Save';
        savedMap[articleUrl] = false;

      } else {
        await fetch('/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: article.title,
            description: article.description,
            image: article.urlToImage,
            source: article.source.name,
            url: article.url
          })
        });

        favBtn.innerText = '❌ Remove';
        savedMap[articleUrl] = true;
      }
    };


    checkBtn.onclick = async (e) => {
      e.stopPropagation();

      checkBtn.innerText = 'Checking…';
      checkBtn.disabled = true;
      checkBtn.style.opacity = '0.6';

      try {
        const res = await fetch('/api/ai-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: article.title,
            description: article.description,
            source: article.source.name
          })
        });

        const ai = await res.json();
        showResultModal(`🧠 ${ai.verdict}`, ai.reason);

      } catch {
        showResultModal('ERROR', 'AI check failed');
      }

      checkBtn.innerText = '🤖 AI Check';
      checkBtn.disabled = false;
      checkBtn.style.opacity = '1';
    };

    summaryBtn.onclick = async (e) => {
      e.stopPropagation();

      summaryBtn.innerText = 'Loading…';
      summaryBtn.disabled = true;
      summaryBtn.style.opacity = '0.6';

      try {
        const res = await fetch('/api/summarize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: article.title,
            description: article.description
          })
        });

        const data = await res.json();
        showResultModal('📝 Summary', data.summary);

      } catch {
        showResultModal('Error', 'Could not generate summary');
      }

      summaryBtn.innerText = '📝 Summary';
      summaryBtn.disabled = false;
      summaryBtn.style.opacity = '1';
    };


    chatBtn.onclick = (e) => {
      e.stopPropagation();

      currentArticle = article;

      const chatBox = document.getElementById('chatBox');
      chatBox.innerHTML = '<div class="ai-msg">👋 Ask me anything about this article!</div>';

      document.getElementById('aiModal').classList.add('open');

      setTimeout(() => {
        document.getElementById('userInput').focus();
      }, 200);
    };

    container.appendChild(clone);
  }
}


async function sendMessage() {
  const input = document.getElementById('userInput');
  const chatBox = document.getElementById('chatBox');

  const text = input.value.trim();
  if (!text) return;

  chatBox.innerHTML += `<div class="user-msg">${text}</div>`;
  input.value = '';

  const typing = document.createElement('div');
  typing.className = 'ai-msg';
  typing.innerHTML = '<span style="opacity:0.6;font-style:italic">Thinking…</span>';
  chatBox.appendChild(typing);
  chatBox.scrollTop = chatBox.scrollHeight;

  try {
    const res = await fetch('/api/ai-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: text,
        title: currentArticle.title,
        description: currentArticle.description,
        source: currentArticle.source.name
      })
    });

    const data = await res.json();
    typing.remove();

    chatBox.innerHTML += `<div class="ai-msg">${data.reply}</div>`;

  } catch {
    typing.innerText = 'Error getting response.';
  }

  chatBox.scrollTop = chatBox.scrollHeight;
}


const searchBtn = document.getElementById('search');
const searchBox = document.getElementById('search-box');


searchBtn.addEventListener('click', () => {
  const query = searchBox.value.trim();
  if (!query) return alert('Enter something!');
  fetchNews(query);
});

searchBox.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    searchBtn.click();
  }
});


searchBox.addEventListener('input', () => {
  clearTimeout(debounceTimer);

  debounceTimer = setTimeout(() => {
    const query = searchBox.value.trim();
    if (query.length > 2) fetchNews(query);
  }, 500);
});


function showResultModal(title, text) {
  document.getElementById('resultTitle').innerText = title;
  document.getElementById('resultText').innerText = text;
  document.getElementById('resultModal').classList.add('open');
}

function closeResult() {
  document.getElementById('resultModal').classList.remove('open');
}


function onNavItemClick(category) {
  fetchNews(category);
}
