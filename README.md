# 🚀 IdeaSpark - Fully Integrated Project

## ✨ What's Inside

This is your **complete, ready-to-run** hackathon idea generator with:

✅ **Authentication System** - Login, Signup, and Session Management  
✅ **Professional UI** - Modern gradient design with responsive layout  
✅ **User Dashboard** - Generate personalized hackathon ideas  
✅ **AI Chat** - Discuss ideas with Gemini AI assistant  
✅ **Chat History** - View and continue all your conversations  
✅ **User Isolation** - Each user sees only their own data  

---

## 🏃 Quick Start (3 Steps)

### 1️⃣ Install Dependencies
```bash
npm install express-session
```

### 2️⃣ Update Environment Variables
Edit `.env` file:
```env
GEMINI_API_KEY=your_actual_gemini_api_key_here
SESSION_SECRET=3a8f7d2e9c1b4a6f8e2d7c5b9a3f1e6d2c8b4a7f9e1d3c6b8a2f4e7d1c5b9a3f
MONGODB_URI=mongodb://127.0.0.1:27017/ideaGenerator
```

> **Note:** The SESSION_SECRET has already been generated for you!

### 3️⃣ Start the Server
```bash
# Make sure MongoDB is running first
npm start
```

Then open: **http://localhost:3000**

---

## 📁 Project Structure

```
ExpressJs/
├── index.js                 # Main server with authentication
├── package.json             # Dependencies (with express-session)
├── .env                     # Environment variables
│
├── models/
│   ├── user.js             # User schema
│   ├── chat.js             # Chat schema (with userId)
│   ├── project.js          # Project schema (with userId)
│   └── responseCache.js    # AI response cache
│
├── services/
│   ├── chatService.js      # AI chat logic (with userId)
│   └── ideaService.js      # Idea generation (with userId)
│
├── views/
│   ├── login.ejs           # 🔐 Login page
│   ├── signup.ejs          # 📝 Signup page
│   ├── home.ejs            # 🏠 Main dashboard
│   ├── idea.ejs            # 💬 Chat interface
│   └── chat-history.ejs    # 📚 Chat history page
│
└── Documentation/
    ├── INTEGRATION_GUIDE.md  # Detailed setup guide
    └── UI_PREVIEW.md         # Design documentation
```

---

## 🎯 Features

### Authentication Pages
- **Login** (`/login`) - Email/password with visibility toggle
- **Signup** (`/signup`) - User registration with validation
- **Auto-redirect** - Logged-in users go straight to home

### Main Application
- **Home** (`/home`) - Generate 4 AI-powered hackathon ideas
  - Configure: Project type, tech stack, duration, difficulty
  - View ideas in beautiful card layout
  - Click any idea to discuss further

- **Chat** (`/idea/:title`) - AI conversation about your idea
  - Ask about architecture, database, code, features
  - Markdown support with code highlighting
  - Session-based conversation history

- **History** (`/chat-history`) - View all your conversations
  - Grid of chat cards with previews
  - Click to continue any conversation
  - Shows message count and timestamps

---

## 🎨 UI Highlights

- **Color Scheme**: Purple-to-violet gradient (#667eea → #764ba2)
- **Responsive**: Mobile, tablet, and desktop optimized
- **Animations**: Smooth transitions and hover effects
- **Professional**: Clean, modern design throughout

---

## 🔒 Security Notes

### Current Implementation
- Session-based authentication
- 24-hour cookie expiration
- User data isolation

### For Production (Recommended)
1. **Hash Passwords**: Use `bcrypt` to hash passwords before storing
2. **HTTPS**: Use SSL/TLS certificates
3. **Secure Sessions**: Set `secure: true` in session config
4. **Environment Variables**: Never commit `.env` to version control
5. **Rate Limiting**: Add rate limiting to prevent abuse

---

## 🐛 Troubleshooting

### "Cannot find module 'express-session'"
```bash
npm install express-session
```

### "MongoServerError: Connection failed"
Make sure MongoDB is running:
```bash
# On Linux/Mac
sudo systemctl start mongod

# Or using Docker
docker run -d -p 27017:27017 mongo
```

### "GEMINI_API_KEY is not set"
1. Get API key from: https://makersuite.google.com/app/apikey
2. Add to `.env` file: `GEMINI_API_KEY=your_key_here`

### Session not persisting
Check that SESSION_SECRET is set in `.env` file

---

## 📊 Database Collections

The app uses MongoDB with these collections:

- **users** - User accounts (name, email, password)
- **projects** - Generated ideas (linked to userId)
- **chats** - Conversation history (linked to userId)
- **responsecaches** - Cached AI responses (for performance)

---

## 🛠️ Development

### Run in Dev Mode
```bash
npm start
# or
nodemon index.js
```

### Clear Database (Fresh Start)
```javascript
// In MongoDB shell
use ideaGenerator
db.projects.drop()
db.chats.drop()
db.responsecaches.drop()
```

### View Logs
Check terminal output for:
- Server started on port 3000
- MongoDB connection status
- API call logs

---

## 📖 API Routes

### Public Routes
- `GET /` - Redirects to login or home
- `GET /login` - Login page
- `GET /signup` - Signup page
- `POST /api/signup` - Register user
- `POST /api/login` - Authenticate user

### Protected Routes (Require Login)
- `GET /home` - Dashboard
- `GET /idea/:title` - Chat interface
- `GET /chat-history` - All conversations
- `POST /api/generate` - Generate ideas
- `POST /api/chat` - Send message
- `GET /api/chat/:title` - Get chat history
- `GET /api/chat-sessions` - Get all user sessions
- `POST /api/logout` - Logout

---

## 🎓 How to Use

1. **Sign Up** - Create your account at `/signup`
2. **Login** - Access your dashboard at `/login`
3. **Generate Ideas** - Fill in the form and click "Generate Ideas"
4. **Discuss** - Click "Discuss Further" on any idea
5. **Chat** - Ask the AI about implementation details
6. **History** - View all chats at `/chat-history`
7. **Continue** - Click any chat card to resume conversation

---

## 🌟 Tech Stack

- **Backend**: Node.js + Express 5
- **Database**: MongoDB + Mongoose
- **AI**: Google Generative AI (Gemini)
- **Template Engine**: EJS
- **Session**: express-session
- **Environment**: dotenv

---

## 📜 License

This project is open source and available for educational purposes.

---

## 🙏 Credits

Built with ❤️ using:
- Google Generative AI (Gemini)
- Express.js
- MongoDB
- Font Awesome icons

---

**Ready to generate amazing hackathon ideas? Let's go! 🚀**

For detailed documentation, see:
- `INTEGRATION_GUIDE.md` - Complete setup guide
- `UI_PREVIEW.md` - Design system documentation