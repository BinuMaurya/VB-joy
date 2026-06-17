const express = require('express');
const router = express.Router();
const Chat = require('./Message'); // Corrected path to Message.js
const mongoose = require('mongoose');

router.get('/inbox/:userId', async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.params.userId);

        const inbox = await Chat.aggregate([
            // 1. Sirf wahi messages dhundo jo is user ke hain
            { $match: { $or: [{ senderId: userId }, { receiverId: userId }] } },
            
            // 2. Messages ko reverse sort karo (latest upar)
            { $sort: { createdAt: -1 } },
            
            // 3. Partner ID nikalne ka logic (Jo main user nahi hai)
            {
                $addFields: {
                    partnerId: {
                        $cond: { if: { $eq: ["$senderId", userId] }, then: "$receiverId", else: "$senderId" }
                    }
                }
            },
            
            // 4. Partner ke hisab se group karo
            {
                $group: {
                    _id: "$partnerId",
                    lastMessage: { $first: "$message" },
                    time: { $first: "$createdAt" },
                    partnerId: { $first: "$partnerId" }
                }
            },

            // 5. Partner ki details fetch karo (Name aur Image)
            {
                $lookup: {
                    from: "users", // Aapke user collection ka naam
                    localField: "partnerId",
                    foreignField: "_id",
                    as: "partnerDetails"
                }
            },
            { $unwind: "$partnerDetails" },
            
            // 6. Final Sorting (Latest chat sabse upar)
            { $sort: { time: -1 } }
        ]);

        res.json(inbox);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;