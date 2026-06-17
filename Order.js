const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
    // Kisne order kiya (Customer)
    customerId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    // Kis dukan se order kiya (Seller) - Yeh sabse zaroori hai
    shopId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Shop', 
        required: true 
    },
    sellerId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    items: [{
        productId: { 
            type: mongoose.Schema.Types.ObjectId, 
            ref: 'Product' 
        },
        name: String,
        quantity: { type: Number, default: 1 },
        price: Number
    }],
    totalAmount: { 
        type: Number, 
        required: true 
    },
    status: { 
        type: String, 
        enum: ['Pending', 'Confirmed', 'Out for Delivery', 'Delivered', 'Cancelled'], 
        default: 'Pending' 
    },
    address: { 
        type: String, 
        required: true 
    },
    phone: { 
        type: String, 
        required: true 
    }
}, { timestamps: true }); // Isse order ka time apne aap record ho jayega

module.exports = mongoose.model('Order', orderSchema);