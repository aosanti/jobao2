const https = require('https');
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const settings = require('./settings');

const app = express();
const PORT = 5000;
// The token signing key is never kept in the code: it comes from the SECRET_KEY variable or the secret.key file.
const loadSecretKey = () => {
    if (process.env.SECRET_KEY) return process.env.SECRET_KEY;
    try {
        const key = fs.readFileSync(path.join(__dirname, 'secret.key'), 'utf8').trim();
        if (key) return key;
    } catch (e) {
        if (e.code !== 'ENOENT') throw e;
    }
    console.warn('No SECRET_KEY or secret.key found. Using a temporary key: users must log in again after a restart.');
    return require('crypto').randomBytes(48).toString('hex');
};
const SECRET_KEY = loadSecretKey();

// HTTPS Configuration - Placeholder for certs
// In a real environment, the user should provide real certs.
// I will attempt to read key.pem and cert.pem if they exist, otherwise fallback to http for now but prepare the code.
let credentials = {};
try {
    credentials = {
        key: fs.readFileSync(path.join(__dirname, 'key.pem'), 'utf8'),
        cert: fs.readFileSync(path.join(__dirname, 'cert.pem'), 'utf8')
    };
} catch (e) {
    console.warn("SSL Certificates not found. Starting with HTTP instead. Please provide key.pem and cert.pem for HTTPS.");
}

app.use(cors());
app.use(bodyParser.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const DATA_FILE = path.join(__dirname, 'data.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR);
}

// Helper to read data
const readData = () => {
    if (!fs.existsSync(DATA_FILE)) return { users: [], files: [] };
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(data || '{}');
    return {
        users: parsed.users || [],
        files: parsed.files || [],
        settings: settings.withDefaults(parsed.settings)
    };
};

// Helper to write data
const writeData = (data) => {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
};

// Initialize Admin User if not exists
const initAdmin = async () => {
    const data = readData();
    if (data.users.length === 0) {
        const hashedPassword = await bcrypt.hash('admin123', 10);
        data.users.push({
            id: uuidv4(),
            username: 'admin',
            password: hashedPassword,
            role: 'admin',
            canUpload: true // Admin always can upload
        });
        writeData(data);
        console.log('Admin user created: admin / admin123');
    }
};
initAdmin();

// Multer Config
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        // Fix for Thai/UTF-8 filenames in Multer
        let originalName = file.originalname;
        try {
            // Busboy/Multer often mangles UTF-8 as Latin1
            const decoded = Buffer.from(originalName, 'latin1').toString('utf8');
            // If it contains Thai characters after decoding but didn't before, use it
            if (/[\u0E00-\u0E7F]/.test(decoded) && !/[\u0E00-\u0E7F]/.test(originalName)) {
                originalName = decoded;
            }
        } catch (e) {}
        cb(null, Date.now() + '-' + originalName);
    }
});
const upload = multer({ storage });

// Helper to fix encoding for DB storage as well
const fixEncoding = (str) => {
    try {
        const decoded = Buffer.from(str, 'latin1').toString('utf8');
        if (/[\u0E00-\u0E7F]/.test(decoded) && !/[\u0E00-\u0E7F]/.test(str)) {
            return decoded;
        }
    } catch (e) {}
    return str;
};

// Login Route
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    console.log(`Login attempt for: ${username}`);
    const data = readData();
    const user = data.users.find(u => u.username === username);

    if (user) {
        console.log(`User found: ${username}, comparing password...`);
        const isMatch = await bcrypt.compare(password, user.password);
        console.log(`Password match: ${isMatch}`);
        if (isMatch) {
            const token = jwt.sign({ 
                id: user.id, 
                username: user.username, 
                role: user.role,
                canUpload: user.canUpload !== undefined ? user.canUpload : true 
            }, SECRET_KEY, { expiresIn: data.settings.sessionMinutes * 60 });
            return res.json({ 
                success: true, 
                token, 
                user: { 
                    id: user.id, 
                    username: user.username, 
                    role: user.role,
                    canUpload: user.canUpload !== undefined ? user.canUpload : true
                } 
            });
        }
    } else {
        console.log(`User NOT found: ${username}`);
    }
    res.status(401).json({ success: false, message: 'Invalid username or password' });
});


// Middleware to protect routes
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ message: 'Authentication required' });

    jwt.verify(token, SECRET_KEY, (err, user) => {
        if (err) return res.status(403).json({ message: 'Invalid or expired token' });
        req.user = user;
        next();
    });
};

// Admin Middleware
const isAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin access required' });
    next();
};

// System settings (Admin only)
app.get('/api/settings', authenticateToken, isAdmin, (req, res) => {
    res.json({ ...readData().settings, serverTime: new Date().toISOString() });
});

app.put('/api/settings', authenticateToken, isAdmin, (req, res) => {
    const result = settings.validate(req.body || {});
    if (!result.settings) return res.status(400).json({ message: result.message });
    const data = readData();
    data.settings = result.settings;
    writeData(data);
    res.json(data.settings);
});

app.post('/api/settings/ntp-test', authenticateToken, isAdmin, async (req, res) => {
    const host = req.body?.ntpServer;
    const result = settings.validate({ sessionMinutes: settings.MIN_MINUTES, ntpServer: host });
    if (!host || !result.settings) return res.status(400).json({ message: 'กรุณาใส่ชื่อ NTP server ให้ถูกต้อง' });
    try {
        res.json(await settings.queryNtp(host));
    } catch (error) {
        res.status(502).json({ message: error.code === 'ENOTFOUND' ? 'ไม่พบชื่อ NTP server นี้' : error.message });
    }
});

// Review access log reports (docx / pdf)
app.use('/api/reports', authenticateToken, require('./reports'));

// Get Users (Admin only)
app.get('/api/users', authenticateToken, isAdmin, (req, res) => {
    const data = readData();
    const users = data.users.map(u => ({ 
        id: u.id, 
        username: u.username, 
        role: u.role,
        canUpload: u.canUpload !== undefined ? u.canUpload : true
    }));
    res.json(users);
});

// Create User (Admin only)
app.post('/api/users', authenticateToken, isAdmin, async (req, res) => {
    const { username, password, role, canUpload } = req.body;
    const data = readData();
    if (data.users.find(u => u.username === username)) {
        return res.status(400).json({ message: 'User already exists' });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = { 
        id: uuidv4(), 
        username, 
        password: hashedPassword, 
        role: role || 'user',
        canUpload: (role === 'admin') ? true : (canUpload !== undefined ? canUpload : true)
    };
    data.users.push(newUser);
    writeData(data);
    res.status(201).json({ id: newUser.id, username: newUser.username, role: newUser.role, canUpload: newUser.canUpload });
});

// Delete User (Admin only)
app.delete('/api/users/:id', authenticateToken, isAdmin, (req, res) => {
    const { id } = req.params;
    const data = readData();
    const userIndex = data.users.findIndex(u => u.id === id);
    
    if (userIndex === -1) {
        return res.status(404).json({ message: 'User not found' });
    }
    
    const userToDelete = data.users[userIndex];
    if (userToDelete.username === 'admin') {
        return res.status(403).json({ message: 'Cannot delete the admin user' });
    }
    
    data.users.splice(userIndex, 1);
    writeData(data);
    res.json({ message: 'User deleted successfully' });
});

// Update User Permission (Admin only)
app.put('/api/users/:id/permissions', authenticateToken, isAdmin, (req, res) => {
    const { id } = req.params;
    const { canUpload, role } = req.body;
    const data = readData();
    const user = data.users.find(u => u.id === id);
    
    if (!user) {
        return res.status(404).json({ message: 'User not found' });
    }
    
    if (role !== undefined) {
        user.role = role;
        if (role === 'admin') user.canUpload = true;
    }
    if (canUpload !== undefined) user.canUpload = canUpload;
    
    writeData(data);
    res.json({ id: user.id, username: user.username, role: user.role, canUpload: user.canUpload });
});

// Reset User Password (Admin only)
app.post('/api/users/:id/reset-password', authenticateToken, isAdmin, async (req, res) => {
    const { id } = req.params;
    const { newPassword } = req.body;
    
    if (!newPassword || newPassword.length < 4) {
        return res.status(400).json({ message: 'Password must be at least 4 characters long' });
    }

    const data = readData();
    const user = data.users.find(u => u.id === id);
    
    if (!user) {
        return res.status(404).json({ message: 'User not found' });
    }
    
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    
    writeData(data);
    res.json({ message: `Password for user ${user.username} has been reset successfully` });
});

// Get Files
app.get('/api/files', authenticateToken, (req, res) => {
    const data = readData();
    let files = data.files;
    
    if (req.user.role !== 'admin') {
        files = files.filter(f => f.allowedUsers.includes(req.user.id) || f.uploadedBy === req.user.id);
    }
    
    res.json(files);
});

// Upload File
app.post('/api/upload', authenticateToken, upload.single('file'), (req, res) => {
    // Check if user has upload permission
    if (req.user.role !== 'admin' && req.user.canUpload === false) {
        return res.status(403).json({ message: 'You do not have permission to upload files' });
    }

    const { allowedUsers } = req.body; 
    const data = readData();
    const originalName = fixEncoding(req.file.originalname);
    
    const newFile = {
        id: uuidv4(),
        filename: req.file.filename,
        originalName: originalName,
        description: "",
        size: req.file.size,
        uploadedBy: req.user.id,
        uploadedByName: req.user.username,
        createdAt: new Date().toISOString(),
        allowedUsers: allowedUsers ? JSON.parse(allowedUsers) : []
    };
    
    data.files.push(newFile);
    writeData(data);
    res.status(201).json(newFile);
});

// Update File Details
app.put('/api/files/:id/details', authenticateToken, (req, res) => {
    const { id } = req.params;
    const { newName, description } = req.body;
    const data = readData();
    const file = data.files.find(f => f.id === id);
    if (!file) return res.status(404).json({ message: 'File not found' });
    const canUpdate = req.user.role === 'admin' || file.uploadedBy === req.user.id;
    if (!canUpdate) return res.status(403).json({ message: 'Access denied' });
    
    if (newName !== undefined) file.originalName = newName;
    if (description !== undefined) file.description = description;
    
    writeData(data);
    res.json(file);
});

// Download File
app.get('/api/download/:id', authenticateToken, (req, res) => {
    const { id } = req.params;
    const data = readData();
    const file = data.files.find(f => f.id === id);
    if (!file) return res.status(404).json({ message: 'File not found' });
    const hasAccess = req.user.role === 'admin' || file.allowedUsers.includes(req.user.id) || file.uploadedBy === req.user.id;
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });
    
    const filePath = path.join(UPLOADS_DIR, file.filename);
    
    // Proper way to send Thai filename in Content-Disposition
    const encodedName = encodeURIComponent(file.originalName);
    res.setHeader('Content-Disposition', `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
    res.sendFile(filePath);
});

// Delete File
app.delete('/api/files/:id', authenticateToken, (req, res) => {
    const { id } = req.params;
    const data = readData();
    const fileIndex = data.files.findIndex(f => f.id === id);
    if (fileIndex === -1) return res.status(404).json({ message: 'File not found' });
    const file = data.files[fileIndex];
    const canDelete = req.user.role === 'admin' || file.uploadedBy === req.user.id;
    if (!canDelete) return res.status(403).json({ message: 'Access denied' });
    const filePath = path.join(UPLOADS_DIR, file.filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    data.files.splice(fileIndex, 1);
    writeData(data);
    res.json({ message: 'File deleted' });
});

// Update File Permissions
app.put('/api/files/:id/permissions', authenticateToken, (req, res) => {
    const { id } = req.params;
    const { allowedUsers } = req.body;
    const data = readData();
    const file = data.files.find(f => f.id === id);
    if (!file) return res.status(404).json({ message: 'File not found' });
    const canUpdate = req.user.role === 'admin' || file.uploadedBy === req.user.id;
    if (!canUpdate) return res.status(403).json({ message: 'Access denied' });
    file.allowedUsers = allowedUsers;
    writeData(data);
    res.json(file);
});

// Change Password
app.post('/api/change-password', authenticateToken, async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const data = readData();
    const user = data.users.find(u => u.id === req.user.id);

    if (!user) {
        return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
        return res.status(400).json({ message: 'Current password is incorrect' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    writeData(data);
    res.json({ success: true, message: 'Password updated successfully' });
});

/*
if (credentials.key && credentials.cert) {
    https.createServer(credentials, app).listen(PORT, () => {
        console.log(`HTTPS Server is running on https://localhost:${PORT}`);
    });
} else {
*/
    app.listen(PORT, () => {
        console.log(`HTTP Server is running on http://localhost:${PORT}`);
    });
// }
