const mongoose = require('mongoose');

const shopSchema = new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    shopName: { type: String, required: true },
    description: { type: String },
    category: { type: String, required: true },
    location: { type: String },
    shopLogo: { type: String, default: "" },
    isApproved: { type: Boolean, default: true } // Admin approval ke liye
});

module.exports = mongoose.model('Shop', shopSchema);