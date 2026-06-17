require('dotenv').config();
const { MongoClient } = require('mongodb');
const dns = require('dns');

// Force Node.js to use Google DNS for resolving MongoDB SRV records
if (dns.setServers) {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
}

const dbURI = process.env.MONGO_URI;

console.log("🔍 Testing MongoDB Connection...\n");
if (!dbURI) {
    console.error("❌ ERROR: MONGO_URI is missing in .env");
    process.exit(1);
}

console.log("Connection String:", dbURI.split('@')[1] ? `mongodb+srv://***@${dbURI.split('@')[1]}` : "Invalid Format");

const client = new MongoClient(dbURI, {
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 30000,
    family: 4
});

async function testConnection() {
    try {
        await client.connect();
        console.log("✅ Connected to MongoDB Atlas!");
        
        const adminDb = client.db("admin");
        const result = await adminDb.command({ ping: 1 });
        console.log("✅ Ping successful:", result);
        await client.close();
        console.log("✅ Connection closed");
        process.exit(0);
    } catch (error) {
        console.log("❌ Connection Failed!");
        console.log("Error:", error.message);
        console.log("\n📋 Debugging Info:");
        if (error.message.includes('querySrv')) {
            console.log("- Type: DNS Issue (Check Cluster ID in .env)");
        } else if (error.name === 'MongoServerSelectionError') {
            console.log("- Type: Network/Whitelist Issue (Check MongoDB Atlas Network Access)");
        }
        console.log("- Error Code:", error.code);
        console.log("- Error Name:", error.name);
        process.exit(1);
    }
}

testConnection();
