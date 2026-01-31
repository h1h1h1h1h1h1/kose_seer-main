
import { createConnection } from 'mysql2/promise';

const config = {
    host: "39.97.34.74",
    port: 3306,
    user: "admin",
    password: "Jx200402!"
};

async function main() {
    try {
        console.log("Connecting to MySQL server...");
        const connection = await createConnection(config);
        console.log("Connected successfully!");

        console.log("Creating database 'seer' if it doesn't exist...");
        await connection.query("CREATE DATABASE IF NOT EXISTS `seer` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
        console.log("Database 'seer' created or already exists.");

        await connection.end();
        console.log("Connection closed.");
    } catch (error) {
        console.error("Error:", error);
        process.exit(1);
    }
}

main();
