#!/bin/bash

# IdeaSpark Integration Script
# This script automates the integration of the enhanced authentication system

echo "🚀 IdeaSpark - Integration Script"
echo "=================================="
echo ""

# Step 1: Backup original files
echo "📦 Step 1: Backing up original files..."
cp index.js index_backup.js 2>/dev/null
cp package.json package_backup.json 2>/dev/null
cp models/chat.js models/chat_backup.js 2>/dev/null
cp models/project.js models/project_backup.js 2>/dev/null
cp services/chatService.js services/chatService_backup.js 2>/dev/null
cp services/ideaService.js services/ideaService_backup.js 2>/dev/null
cp views/home.ejs views/home_backup.ejs 2>/dev/null
cp views/idea.ejs views/idea_backup.ejs 2>/dev/null
echo "✅ Backups created"
echo ""

# Step 2: Replace files
echo "🔄 Step 2: Replacing files with enhanced versions..."
mv index_new.js index.js
mv package_new.json package.json
mv models/chat_new.js models/chat.js
mv models/project_new.js models/project.js
mv services/chatService_new.js services/chatService.js
mv services/ideaService_new.js services/ideaService.js
mv views/home_new.ejs views/home.ejs
mv views/idea_new.ejs views/idea.ejs
echo "✅ Files replaced"
echo ""

# Step 3: Install dependencies
echo "📥 Step 3: Installing new dependencies..."
npm install express-session
echo "✅ Dependencies installed"
echo ""

# Step 4: Check .env file
echo "🔍 Step 4: Checking environment variables..."
if [ ! -f .env ]; then
    echo "⚠️  Warning: .env file not found!"
    echo "Creating .env file with template..."
    SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    cat > .env << EOF
GEMINI_API_KEY=your_gemini_api_key_here
SESSION_SECRET=${SESSION_SECRET}
MONGODB_URI=mongodb://127.0.0.1:27017/ideaGenerator
EOF
    echo "✅ .env file created with random SESSION_SECRET"
    echo "⚠️  Please update GEMINI_API_KEY in .env file!"
else
    # Check if SESSION_SECRET exists
    if ! grep -q "SESSION_SECRET" .env; then
        echo "Adding SESSION_SECRET to .env..."
        SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
        echo "" >> .env
        echo "SESSION_SECRET=${SESSION_SECRET}" >> .env
        echo "✅ SESSION_SECRET added"
    else
        echo "✅ .env file exists with SESSION_SECRET"
    fi
    
    # Check if GEMINI_API_KEY exists
    if ! grep -q "GEMINI_API_KEY" .env; then
        echo "⚠️  Warning: GEMINI_API_KEY not found in .env"
        echo "Adding placeholder..."
        echo "GEMINI_API_KEY=your_gemini_api_key_here" >> .env
    fi
fi
echo ""

echo "✨ Integration Complete!"
echo ""
echo "📋 Next Steps:"
echo "1. Update GEMINI_API_KEY in .env file if not already set"
echo "2. Make sure MongoDB is running"
echo "3. (Optional) Clear database collections for clean start"
echo "4. Start the server with: npm start"
echo ""
echo "📚 For more information, see INTEGRATION_GUIDE.md"
echo ""
echo "🎉 Happy Hacking!"
