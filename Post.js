const mongoose = require('mongoose');

const postSchema = new mongoose.Schema({
    // Seller ki ID jo User model se link hai
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    username: String,
    userPic: String,
    productName: String,
    price: Number,
    mediaUrl: String,
    caption: String,
    mediaType: { type: String, enum: ['image', 'video'] },
    sellerPhone: String, // Added
    talentCategory: { type: String, default: 'none' }, // Added
    type: { type: String, default: 'post' }, // Added
    
    // Likes: User IDs ka array, default khali rakha hai
    likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], 
    
    // Comments: Array of objects, default khali rakha hai
    comments: {
        type: [{
            userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            username: String,
            text: String,
            date: { type: Date, default: Date.now }
        }],
        default: [] 
    }
}, { timestamps: true });

module.exports = mongoose.model('Post', postSchema);