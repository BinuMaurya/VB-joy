const mongoose = require('mongoose');

const ReelSchema = new mongoose.Schema({
  url: String,
  caption: String,
  user: String, // Ye line add karein agar aap username save karna chahte hain
  likes: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});
module.exports = mongoose.model('Reel', ReelSchema);
