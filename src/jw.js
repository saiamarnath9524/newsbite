require('dotenv').config({
  path: require('path').join(__dirname, '../.env')
});

const express = require('express');
const app = express();
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const Groq = require('groq-sdk');

// Validate required environment variables
const requiredEnvVars = ['JWT_SECRET', 'GROQ_API_KEY', 'NEWS_API_KEY'];
for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`Missing required environment variable: ${envVar}`);
    process.exit(1);
  }
}

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

require('./db');
const User = require('./models/User');
const auth = require('./middleware/auth');

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, '../project-sub'));
app.use(express.static(path.join(__dirname, '../public')));

app.get('/', (req, res) => res.render('login'));
app.get('/login', (req, res) => res.render('login'));
app.get('/signup', (req, res) => res.render('signup'));

app.post('/signup', async (req, res) => {
  try {
    const { username, password } = req.body;

    const exists = await User.findOne({ username });
    if (exists) return res.send('User already exists');

    const hashedPassword = await bcrypt.hash(password, 10);

    await User.create({
      username,
      password: hashedPassword,
      favorites: []
    });

    res.redirect('/login');
  } catch (err) {
    res.status(500).send('Signup error');
  }
});

app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user) return res.send('Invalid username');

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.send('Invalid password');

    const token = jwt.sign(
      { id: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.cookie('token', token, { httpOnly: true });
    res.redirect('/news');
  } catch (err) {
    res.status(500).send('Login error');
  }
});

app.get('/news', auth, (req, res) => {
  res.render('news', { username: req.user.username });
});

app.post('/favorites', auth, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user.id, {
      $push: { favorites: req.body }
    });

    res.json({ message: 'Added to favorites ⭐' });

  } catch (err) {
    res.status(500).json({ message: 'Error saving favorite' });
  }
});

app.get('/favorites', auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json(user.favorites);
});

app.post('/favorites/remove', auth, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user.id, {
      $pull: { favorites: { url: req.body.url } }
    });

    res.json({ message: 'Removed from favorites ❌' });

  } catch (err) {
    res.status(500).json({ message: 'Error removing favorite' });
  }
});

app.get('/saved', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    res.render('saved', {
      username: user.username,
      favorites: user.favorites
    });

  } catch (err) {
    res.status(500).send('Saved news error');
  }
});

app.get('/logout', (req, res) => {
  res.clearCookie('token');
  res.redirect('/login');
});

app.post('/api/ai-check', auth, async (req, res) => {
  try {
    const { title, description, source } = req.body;

    const prompt = `
Strictly return valid JSON only:

{
  "verdict": "REAL or FAKE",
  "reason": "short explanation"
}

News:
Title: ${title}
Description: ${description}
Source: ${source}
`;

    const completion = await groq.chat.completions.create({
      model: 'openai/gpt-oss-20b',
      messages: [
        { role: 'user', content: prompt }
      ],
      temperature: 0.3
    });

    const text = completion.choices[0].message.content;

    let parsed;

    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = {
        verdict: 'UNKNOWN',
        reason: text
      };
    }

    res.json(parsed);

  } catch (err) {
    console.error('Groq ai-check error:', err.message);
    res.status(500).json({
      verdict: 'ERROR',
      reason: 'Groq API failed'
    });
  }
});

app.post('/api/summarize', auth, async (req, res) => {
  try {
    const { title, description } = req.body;

    const prompt = `
Summarize this news in 2-3 lines:

Title: ${title}
Description: ${description}
`;

    const completion = await groq.chat.completions.create({
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user', content: prompt }]
    });

    res.json({
      summary: completion.choices[0].message.content
    });

  } catch (err) {
    console.error('Groq summarize error:', err.message);
    res.json({ summary: 'Error generating summary' });
  }
});


app.post('/api/ai-chat', auth, async (req, res) => {
  try {
    const { question, title, description } = req.body;

    const prompt = `
News:
${title}
${description}

User Question:
${question}

Answer clearly.
`;

    const completion = await groq.chat.completions.create({
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user', content: prompt }]
    });

    res.json({
      reply: completion.choices[0].message.content
    });

  } catch (err) {
    console.error('Groq ai-chat error:', err.message);
    res.json({ reply: 'AI error' });
  }
});

// Proxy endpoint for News API (keeps API key server-side)
app.get('/api/news', auth, async (req, res) => {
  try {
    const query = req.query.q || 'India';
    const apiKey = process.env.NEWS_API_KEY;

    if (!apiKey) {
      return res.status(500).json({ error: 'News API key not configured' });
    }

    const response = await fetch(`https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&apiKey=${apiKey}`);
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch news' });
  }
});

app.get('/credibility', auth, (req, res) => {
  res.render('credibility');
});
const PORT = 3000;

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});