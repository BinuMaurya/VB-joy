const mongoose = require('mongoose');

const coinTransactionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true }, // Example: +5 or -50
    type: { type: String, enum: ['earn', 'redeem'], required: true },
    reason: { type: String, required: true }, // Example: "Commented on post", "Redeemed on Order #123"
    date: { type: Date, default: Date.now }
});

module.exports = mongoose.model('CoinTransaction', coinTransactionSchema);