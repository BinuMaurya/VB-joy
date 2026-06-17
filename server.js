/**
 * Source Repository: https://github.com/BinuMaurya/VB-joy.git
 */
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const http = require('http');
const webpush = require('web-push');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const dns = require('dns');

// Force Node.js to use Google DNS for resolving MongoDB SRV records
if (dns.setServers) {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
}

const app = express();
const server = http.createServer(app);

// --- 1. MIDDLEWARES ---
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// --- VAPID KEYS (Push Notifications) ---
const vapidPublicKey = process.env.VAPID_PUBLIC_KEY?.trim();
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();
if (vapidPublicKey && vapidPrivateKey) {
    try {
        webpush.setVapidDetails('mailto:support@smartcore.com', vapidPublicKey, vapidPrivateKey);
        console.log("✅ Push Notifications enabled.");
    } catch (e) {
        console.log("⚠️ Push Notifications disabled. Invalid VAPID keys:", e.message);
    }
} else {
    console.log("⚠️ VAPID keys missing in .env. Push notifications disabled.");
}

// --- 2. STATIC FILES & DIRECTORY ---
const uploadDir = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) { fs.mkdirSync(uploadDir); }
app.use('/uploads', express.static(uploadDir));

// --- FRONTEND STATIC FILES ---
const frontendDir = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendDir));
// CSS folder support
app.use('/css', express.static(path.join(__dirname, '..', 'css')));

app.get('/manifest.json', (req, res) => {
    res.sendFile(path.join(frontendDir, 'manifest.json'));
});




// --- 3. MONGODB CONNECTION ---
let dbURI = process.env.MONGO_URI;

if (!dbURI) {
    console.error("❌ ERROR: MONGO_URI is not defined in .env file!");
    process.exit(1);
}

if (dbURI.includes('<password>') || dbURI.includes('your_cluster')) {
    console.error("❌ ERROR: Check placeholders in .env file.");
    process.exit(1);
}

const hostPart = dbURI.includes('@') ? dbURI.split('@')[1].split('/')[0] : "Check URI Format";
console.log(`🔄 DB Status: Attempting connection to [${hostPart.trim()}]`);

mongoose.connect(dbURI, { 
    serverSelectionTimeoutMS: 30000, // 30 seconds for unstable networks
    connectTimeoutMS: 30000,
    retryWrites: true,
    w: 'majority'
})
  .then(() => console.log("✅ MongoDB Connected Successfully 🚀"))
  .catch(err => {
    if (err.name === 'MongoParseError' || err.code === 'ECONNREFUSED' || err.message.includes('querySrv')) {
        console.error("\n❌ DNS Error: MongoDB Cluster resolve nahi ho raha. Yeh SRV records ya internet issues ki wajah se hota hai.");
        console.error(`Host: ${hostPart}`);
        console.error(`Error Details: ${err.message}`);
        console.error("\nTip: Agar aap Jio/Airtel use kar rahe hain, toh Standard Connection String (mongodb://) use karein.");
        console.error("\nTip: Aapka network SRV records block kar raha hai. MongoDB Atlas se 'Standard Connection String' (Node.js driver 2.2.12 or later) copy karke .env mein dalein.");
    } else if (err.name === 'MongooseServerSelectionError') {
        console.error("\n❌ Connection Timeout: IP Whitelist check karein.");
        console.error("Tip: MongoDB Atlas -> Network Access -> Add Current IP Address.");
    } else {
        console.log("❌ DB Connection Error: ", err);
    }
    process.exit(1);
  });

// ... Existing models loading via require ...
const User = require('./User');
const Post = require('./Post');
const Message = require('./Message');
const Order = require('./Order');
const Shop = require('./shop');
const Wallet = mongoose.models.Wallet || mongoose.model('Wallet', new mongoose.Schema({ userId: String, balance: { type: Number, default: 100 } }));
const Story = mongoose.models.Story || mongoose.model('Story', new mongoose.Schema({ userId: String, username: String, userPic: String, mediaUrl: String, createdAt: { type: Date, default: Date.now, expires: 86400 } }));
const Subscription = mongoose.models.Subscription || mongoose.model('Subscription', new mongoose.Schema({ userId: String, subscription: Object }));
const CommunityRequest = mongoose.models.CommunityRequest || mongoose.model('CommunityRequest', new mongoose.Schema({ userId: String, username: String, query: String, location: { type: { type: String, default: 'Point' }, coordinates: [Number] }, createdAt: { type: Date, default: Date.now } }).index({ location: "2dsphere" }));

// --- 5. SOCKET.IO LOGIC ---
const io = new Server(server, { cors: { origin: "*" } });
io.on('connection', (socket) => {
    socket.on('join_room', (userId) => socket.join(userId));
    socket.on('join_seller_room', (sellerId) => socket.join(`seller_${sellerId}`));
    
    socket.on('enter_shop', (data) => {
        io.to(data.ownerId).emit('buyer_entered_shop', { visitorName: data.visitorName });
    });

    socket.on('send_message', async (data) => {
        try {
            const newMessage = new Message({
                roomId: data.roomId || [data.senderId, data.receiverId].sort().join('_'),
                senderId: data.senderId,
                receiverId: data.receiverId,
                message: data.message || data.text
            });
            const savedMsg = await newMessage.save();
            
            // Real-time delivery
            io.to(data.receiverId).emit('receive_message', savedMsg);

            // Push Notification trigger if offline
            const sub = await Subscription.findOne({ userId: data.receiverId });
            if (sub) {
                const payload = JSON.stringify({
                    title: `Message from @${data.senderName || 'User'}`,
                    body: data.message || "Sent a media file",
                    url: `/private-chat.html?partnerId=${data.senderId}`
                });
                webpush.sendNotification(sub.subscription, payload).catch(e => console.error("Push Error", e));
            }
        } catch (err) { console.error(err); }
    });
});

// --- 6. MULTER CONFIG ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Create uploads directory if it doesn't exist
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const filename = (file.mimetype.includes('video') ? 'vid_' : 'img_') + Date.now() + path.extname(file.originalname);
        cb(null, filename);
    }
});
const upload = multer({ 
    storage: storage, 
    limits: { fileSize: 100 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        // If no file is provided (e.g., only a mediaUrl is sent), let Multer proceed.
        // The route handler will then check if mediaUrl is present.
        if (!file) {
            return cb(null, true);
        }
        // If a file is provided, validate its mimetype.
        if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image and video files are allowed.'));
        }
    }
});

// --- 7. API ROUTES ---

// STORY ROUTES
app.post('/api/community/request', async (req, res) => {
    try {
        const newReq = new CommunityRequest(req.body);
        await newReq.save();
        // Notify nearby sellers via socket (logic can be expanded)
        res.json({ success: true, message: "Request broadcasted to nearby sellers! 📡" });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.get('/api/community/requests/nearby', async (req, res) => {
    try {
        const { lat, lng } = req.query;
        const requests = await CommunityRequest.find({
            location: { $near: { $geometry: { type: "Point", coordinates: [parseFloat(lng), parseFloat(lat)] }, $maxDistance: 5000 } }
        }).sort({ createdAt: -1 }).limit(10);
        res.json(requests);
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/shops/nearby', async (req, res) => {
    try {
        const { lat, lng } = req.query;
        if (!lat || !lng) return res.status(400).json({ success: false, message: 'Missing coordinates' });

        const nearbyShops = await Shop.find({
            location: {
                $near: {
                    $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
                    $maxDistance: 5000
                },
                isOpen: true // Only show open shops on the map
            }
        }).limit(20);

        res.json(nearbyShops);
    } catch (err) {
        console.error('Nearby shops error:', err.message);
        res.status(500).json([]);
    }
});

app.get('/api/shops/all', async (req, res) => {
    try {
        const shops = await Shop.find();
        res.json(shops);
    } catch (err) {
        console.error('Get all shops error:', err.message);
        res.status(500).json([]);
    }
});

app.post('/api/notifications/subscribe', async (req, res) => {
    try {
        const { userId, subscription } = req.body;
        await Subscription.findOneAndUpdate({ userId }, { subscription }, { upsert: true });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.post('/api/stories/upload', upload.single('media'), async (req, res) => {
    try {
        const userId = req.body.userId;
        if (!userId) return res.status(400).json({ success: false, message: "UserId missing in request" });

        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ success: false, message: "User not found" });
        
        const newStory = new Story({
            userId: req.body.userId,
            username: user.username,
            userPic: user.profilePic,
            mediaUrl: `/uploads/${req.file.filename}`
        });
        await newStory.save();
        res.json({ success: true, story: newStory });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});


// AUTH ROUTES
app.post('/api/auth/signup', async (req, res) => {
    try {
        const { email, password, username } = req.body;
        if (!email || !password || !username) {
            return res.status(400).json({ success: false, message: "Missing fields" });
        }
        const existingUser = await User.findOne({ email });
        if (existingUser) return res.status(400).json({ success: false, message: "Email already exists" });

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ ...req.body, password: hashedPassword });
        const savedUser = await newUser.save();
        
        // Initialize wallet
        await new Wallet({ userId: savedUser._id, balance: 100 }).save();
        
        res.status(201).json({ success: true, message: "Registered!", user: savedUser });
    } catch (err) {
        res.status(500).json({ success: false, message: err.code === 11000 ? 'Email exists' : err.message });
    }
});

// VIRTUAL SHOP CONTROL ROUTES
app.post('/api/shops/register', async (req, res) => {
    try {
        const { userId, name, category, location, phone } = req.body;
        const existingShop = await Shop.findOne({ ownerId: userId });
        if (existingShop) return res.status(400).json({ message: "Shop already registered!" });

        const newShop = new Shop({
            name,
            category,
            ownerId: userId,
            location,
            shopPassword: phone.slice(-4), // Default digital key as last 4 digits of phone
            isOpen: true
        });
        const savedShop = await newShop.save();
        await User.findByIdAndUpdate(userId, { isSeller: true, role: 'seller' });
        res.status(201).json({ success: true, shopId: savedShop._id });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/api/shops/details/:id', async (req, res) => {
    try {
        const shop = await Shop.findById(req.params.id);
        if (!shop) return res.status(404).json({ message: "Shop not found" });
        const products = await Post.find({ sellerId: shop.ownerId });
        res.json({ shop, products });
    } catch (err) { res.status(500).json({ message: "Error loading shop" }); }
});

app.get('/api/shops/owner/:ownerId', async (req, res) => {
    try {
        const shop = await Shop.findOne({ ownerId: req.params.ownerId });
        res.json(shop);
    } catch (err) { res.status(404).json(null); }
});

app.post('/api/shops/toggle-status', async (req, res) => {
    try {
        const { shopId, password, status } = req.body;
        const shop = await Shop.findById(shopId);
        if (shop.shopPassword === password) {
            shop.isOpen = status;
            await shop.save();
            res.json({ success: true, message: `Shop is now ${status ? 'OPEN' : 'CLOSED'}` });
        } else {
            res.status(401).json({ success: false, message: "Wrong Shop Key!" });
        }
    } catch (err) { res.status(500).json({ success: false }); }
});

app.post('/api/shops/save-theme', async (req, res) => {
    try {
        const { shopId, theme } = req.body;
        const shop = await Shop.findByIdAndUpdate(shopId, { themeConfig: theme }, { new: true });
        // Broadcast to everyone that a shop is being renovated
        io.emit('shop_renovated', { shopId, shopName: shop.name, type: 'theme' });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.post('/api/shops/save-decor', async (req, res) => {
    try {
        const { shopId, decor } = req.body;
        const shop = await Shop.findByIdAndUpdate(shopId, { decorItems: decor }, { new: true });
        io.emit('shop_renovated', { shopId, shopName: shop.name, type: 'decor' });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.post('/api/shops/save-layout', async (req, res) => {
    try {
        const { shopId, layout } = req.body;
        await Shop.findByIdAndUpdate(shopId, { layoutConfig: layout });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const user = await User.findOne({ email: req.body.email });
        if (user && await bcrypt.compare(req.body.password, user.password)) {
            res.json({ success: true, user });
        } else {
            res.status(401).json({ success: false, message: "Invalid credentials" });
        }
    } catch (err) { res.status(500).json({ success: false }); }
});

// USER & PROFILE ROUTES
app.get('/api/users/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: "Invalid User ID" });
        }
        const user = await User.findById(req.params.id).select('-password');
        if (!user) return res.status(404).json({ error: "User not found" });
        
        const wallet = await Wallet.findOne({ userId: req.params.id }) || { balance: 0 };
        res.json({ ...user._doc, wallet: wallet.balance });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET CONVERSATIONS FOR A USER
app.get('/api/chats/conversations/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        const messages = await Message.find({
            $or: [{ senderId: userId }, { receiverId: userId }]
        }).sort({ createdAt: -1 });

        const conversations = [];
        const partners = new Set();

        for (const msg of messages) {
            const partnerId = msg.senderId === userId ? msg.receiverId : msg.senderId;
            if (!partners.has(partnerId)) {
                partners.add(partnerId);
                const partner = await User.findById(partnerId);
                if (partner) {
                    conversations.push({
                        otherUserId: partnerId,
                        username: partner.username,
                        profilePic: partner.profilePic || "/uploads/default.png",
                        lastMessage: msg.message || "[Media]",
                        time: msg.createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    });
                }
            }
        }
        res.json(conversations);
    } catch (err) { res.status(500).json([]); }
});

app.post('/api/user/update-profile', async (req, res) => {
    try {
        const { userId, username, bio, email, phone } = req.body;
        const updated = await User.findByIdAndUpdate(userId, { username, bio, email, phone }, { new: true });
        res.json({ success: true, user: updated });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.post('/api/user/update-pic', upload.single('profilePic'), async (req, res) => {
    try {
        const imageUrl = `/uploads/${req.file.filename}`;
        await User.findByIdAndUpdate(req.body.userId, { profilePic: imageUrl });
        res.json({ success: true, imageUrl });
    } catch (err) { res.status(500).json({ success: false }); }
});

app.get('/api/users/search', async (req, res) => {
    try {
        const users = await User.find({ username: { $regex: req.query.q, $options: 'i' } }).limit(10);
        res.json(users);
    } catch (err) { res.status(500).json([]); }
});

// POSTS & STORIES ROUTES
app.get('/api/posts/all', async (req, res) => {
    try {
        const query = req.query.type ? { type: req.query.type } : {};
        const posts = await Post.find(query).sort({ createdAt: -1 });
        res.json(posts);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/posts/:postId', async (req, res) => {
    try {
        const post = await Post.findById(req.params.postId);
        if (!post) return res.status(404).json({ success: false, message: 'Post not found' });
        res.json(post);
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/api/posts/user/:userId', async (req, res) => {
    try {
        const posts = await Post.find({ sellerId: req.params.userId }).sort({ createdAt: -1 });
        res.json(posts);
    } catch (err) { res.status(500).json([]); }
});









app.post('/api/posts/create', upload.single('media'), async (req, res) => {
    try {
        // This is the correct and updated route handler
        // Check if file uploaded (multer) or external URL (body)
        let finalMediaUrl = req.file ? `/uploads/${req.file.filename}` : (req.body.mediaUrl || "");
        
        if (!finalMediaUrl || finalMediaUrl.trim() === "") {
            return res.status(400).json({ success: false, message: 'Photo upload karein ya link paste karein!' });
        }

        // Determine if video based on file type or manual type from frontend
        const isVideo = req.file ? req.file.mimetype.startsWith('video') : (req.body.type === 'reel' || finalMediaUrl.includes('.mp4'));
        
        const { userId, username, userPic, productName, price, caption, talentCategory, type } = req.body;
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User verify nahi ho paaya. Login check karein.' });
        }

        // Price validation for Shopping category
        if (talentCategory === 'none' && (!price || Number(price) <= 0)) {
            return res.status(400).json({ success: false, message: 'Price is mandatory for Shopping/Product category posts.' });
        }

        const newPost = new Post({ // Use the Mongoose model
            sellerId: userId,
            username: username || user.username,
            userPic: userPic || user.profilePic,
            productName: productName || "",
            price: isNaN(Number(price)) ? 0 : Number(price),
            caption: caption || '',
            mediaUrl: finalMediaUrl,
            mediaType: isVideo ? 'video' : 'image',
            talentCategory: talentCategory || 'none',
            type: type || (isVideo ? 'reel' : 'post'),
            sellerPhone: user.phone || "",
            likes: [],
            comments: []
        });
        
        await newPost.save();
        res.json({ success: true, post: newPost, message: 'Post created successfully' });
    } catch (err) { 
        console.error('Upload Error:', err);
        res.status(500).json({ success: false, message: err.message }); 
    }
});

app.post('/api/posts/like', async (req, res) => {
    try {
        const { postId, userId } = req.body;
        const post = await Post.findById(postId);
        if (!post) return res.status(404).json({ success: false });

        const index = post.likes.indexOf(userId);
        if (index > -1) {
            post.likes.splice(index, 1);
        } else {
            post.likes.push(userId);
        }
        await post.save();
        res.json({ success: true, likesCount: post.likes.length, isLiked: !(index > -1) });
    } catch (err) { res.status(500).json({ success: false }); }
});


app.get('/api/stories/all', async (req, res) => {
    try {
        const stories = await Story.find().sort({ createdAt: -1 });
        res.json(stories);
    } catch (err) { res.status(500).json([]); }
});

app.post('/api/posts/comment', async (req, res) => {
    try {
        const { postId, userId, text } = req.body;
        const post = await Post.findById(postId);
        const user = await User.findById(userId);
        
        if (!post || !user) return res.status(404).json({ success: false, message: "Post or User not found" });

        post.comments.push({ userId: user._id, username: user.username, text });
        await post.save();

        // Reward Logic: 10 comments = ₹1 (1.0 balance in wallet)
        user.commentCount = (user.commentCount || 0) + 1;
        if (user.commentCount % 10 === 0) {
            await Wallet.findOneAndUpdate(
                { userId: userId },
                { $inc: { balance: 1 } },
                { upsert: true }
            );
        }
        await user.save();
        res.json({ success: true, comments: post.comments });
    } catch (err) { res.status(500).json({ success: false }); }
});

// CHAT ROUTES
app.get('/api/chat/inbox/:userId', async (req, res) => {
    try {
        const messages = await Message.find({
            $or: [
                { senderId: req.params.userId },
                { receiverId: req.params.userId }
            ]
        }).sort({ createdAt: -1 });

        // Group by partner and get last message
        const inboxMap = new Map();
        for (const msg of messages) {
            const partnerId = msg.senderId === req.params.userId ? msg.receiverId : msg.senderId;
            if (!inboxMap.has(partnerId)) {
                const partner = await User.findById(partnerId).select('-password');
                inboxMap.set(partnerId, {
                    partnerId: partnerId,
                    partnerDetails: { name: partner?.username || 'Unknown', profilePic: partner?.profilePic },
                    lastMessage: msg.message || '[Media]',
                    time: msg.createdAt
                });
            }
        }
        
        res.json(Array.from(inboxMap.values()).sort((a, b) => new Date(b.time) - new Date(a.time)));
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/chat/messages/:senderId/:receiverId', async (req, res) => {
    try {
        const messages = await Message.find({
            $or: [
                { senderId: req.params.senderId, receiverId: req.params.receiverId },
                { senderId: req.params.receiverId, receiverId: req.params.senderId }
            ]
        }).sort({ createdAt: 1 });
        res.json(messages);
    } catch (err) { res.status(500).json([]); }
});

// WALLET & ORDERS & ANALYTICS
app.get('/api/wallet/balance/:userId', async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.userId)) return res.status(400).json({ error: "Invalid ID" });
    let wallet = await Wallet.findOne({ userId: req.params.userId });
    if (!wallet) wallet = await Wallet.create({ userId: req.params.userId, balance: 100 });
    res.json(wallet);
});


app.post('/api/orders/place', async (req, res) => {
    try {
        const order = new Order(req.body);
        await order.save();
        if (req.body.coinsUsed > 0) {
            await Wallet.findOneAndUpdate({ userId: req.body.customerId }, { $inc: { balance: -(req.body.coinsUsed / 10) } });
        }
        io.to(`seller_${req.body.sellerId}`).emit('new_order_received', order);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/orders/user/:userId', async (req, res) => {
    try {
        const orders = await Order.find({ customerId: req.params.userId }).sort({ createdAt: -1 });
        res.json(orders);
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/orders/buyer/:userId', async (req, res) => {
    try {
        const orders = await Order.find({ customerId: req.params.userId }).sort({ createdAt: -1 });
        res.json(orders);
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/orders/seller/:userId', async (req, res) => {
    try {
        const orders = await Order.find({ sellerId: req.params.userId }).sort({ createdAt: -1 });
        res.json(orders);
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/orders/:orderId', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.orderId)) {
            return res.status(400).json({ error: "Invalid Order ID" });
        }
        const order = await Order.findById(req.params.orderId);
        if (!order) return res.status(404).json({ error: "Order not found" });
        res.json(order);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/orders/status/:orderId', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.orderId)) {
            return res.status(400).json({ success: false, error: "Invalid Order ID" });
        }
        const { status } = req.body;
        const order = await Order.findByIdAndUpdate(req.params.orderId, { status }, { new: true });
        if (!order) return res.status(404).json({ success: false, error: "Order not found" });
        res.json({ success: true, order });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

app.get('/api/seller/analytics/:sellerId', async (req, res) => {
    try {
        const orders = await Order.find({ sellerId: req.params.sellerId, status: 'delivered' });
        const revenue = orders.reduce((sum, o) => sum + o.totalAmount, 0);
        
        // Simple dummy chart and hot product data
        res.json({ 
            success: true, 
            revenue, 
            ordersCount: orders.length, 
            weeklyValues: [15, 25, 45, 30, 60, 40, 55],
            hotProducts: [{ name: "Handmade Saree", sold: 42 }, { name: "Local Spices", sold: 28 }]
        });
    } catch (err) { res.status(500).json({ success: false }); }
});

// FOLLOW SYSTEM ROUTES
app.post('/api/users/follow', async (req, res) => {
    try {
        const { followerId, followingId } = req.body;
        if (followerId === followingId) return res.status(400).json({ success: false });

        await User.findByIdAndUpdate(followerId, { $addToSet: { following: followingId } });
        await User.findByIdAndUpdate(followingId, { $addToSet: { followers: followerId } });

        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});

// AI ONBOARDING STEP UPDATE
app.post('/api/users/onboard-progress', async (req, res) => {
    try {
        const { userId } = req.body;
        const user = await User.findByIdAndUpdate(userId, { $inc: { onboardingStep: 1 } }, { new: true });
        res.json({ success: true, currentStep: user.onboardingStep });
    } catch (err) { res.status(500).json({ success: false }); }
});

// BLOCK USER API
app.post('/api/users/block', async (req, res) => {
    try {
        const { userId, targetId } = req.body;
        if (userId === targetId) return res.status(400).json({ success: false });

        // Add to block list and remove from followers/following
        await User.findByIdAndUpdate(userId, { $addToSet: { blockedUsers: targetId }, $pull: { following: targetId, followers: targetId } });
        await User.findByIdAndUpdate(targetId, { $pull: { following: userId, followers: userId } });

        res.json({ success: true, message: "User blocked" });
    } catch (err) { res.status(500).json({ success: false }); }
});

// UNBLOCK USER API
app.post('/api/users/unblock', async (req, res) => {
    try {
        const { userId, targetId } = req.body;
        await User.findByIdAndUpdate(userId, { $pull: { blockedUsers: targetId } });
        res.json({ success: true, message: "User unblocked" });
    } catch (err) { res.status(500).json({ success: false }); }
});

// GET BLOCKED USERS
app.get('/api/users/blocked/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId).populate('blockedUsers', 'username profilePic role');
        res.json(user.blockedUsers || []);
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/users/followers/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId).populate('followers', 'username profilePic role');
        res.json(user.followers || []);
    } catch (err) { res.status(500).json([]); }
});

app.get('/api/users/following/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId).populate('following', 'username profilePic role');
        res.json(user.following || []);
    } catch (err) { res.status(500).json([]); }
});

// --- 8. START SERVER ---
const DEFAULT_PORT = 5002;
let PORT = parseInt(process.env.PORT, 10) || DEFAULT_PORT;

// Express routes ko before listening se initialize karo
app.get('/', (req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
});

// Multer error handling middleware
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ success: false, message: 'File too large. Max 100MB allowed.' });
        }
        return res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
    } else if (err) {
        return res.status(400).json({ success: false, message: err.message });
    }
    next();
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        PORT++;
        server.listen(PORT);
    }
});

server.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📱 Open in browser: http://localhost:${PORT}`);
    console.log(`✅ API endpoints ready!\n`);
});