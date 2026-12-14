import React, { useState, useEffect, useCallback, createContext, useContext } from 'react';
import { 
  BrowserRouter as Router, 
  Routes, 
  Route, 
  Navigate, 
  useNavigate 
} from 'react-router-dom';
import axios from 'axios';
import { 
  FileText, 
  Upload, 
  Download, 
  Trash2, 
  UserPlus, 
  LogOut, 
  User, 
  Lock, 
  Search,
  Users,
  Settings,
  Shield,
  Edit2,
  X,
  File as FileIcon,
  Database,
  RotateCcw,
  ClipboardList,
  ArrowRight,
  CalendarDays,
  Check
} from 'lucide-react';
import WeeklyReport, { today } from './WeeklyReport';
import BackupCheck from './BackupCheck';
import PrismVpc from './PrismVpc';
import FirewallDaily from './FirewallDaily';
import LogStorage from './LogStorage';
import AdminSettings from './AdminSettings';
import './App.css';

const API_URL = '/api';

// The times written in a login token, or null when it cannot be read.
const tokenClaims = (token: string | null): { iat: number; exp: number } | null => {
  try {
    return JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
};

// --- Auth Context ---
const AuthContext = createContext<any>(null);

const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedUser = localStorage.getItem('sftp_user');
    const token = localStorage.getItem('sftp_token');
    if (savedUser && token) {
      setUser(JSON.parse(savedUser));
    }
    setLoading(false);
  }, []);

  const login = async (username, password) => {
    try {
      const res = await axios.post(`${API_URL}/login`, { username, password });
      if (res.data.success) {
        localStorage.setItem('sftp_token', res.data.token);
        // Counted on this PC's clock, so a wrong clock does not end the session early or late.
        const claims = tokenClaims(res.data.token);
        if (claims) localStorage.setItem('sftp_expires', String(Date.now() + (claims.exp - claims.iat) * 1000));
        localStorage.setItem('sftp_user', JSON.stringify(res.data.user));
        setUser(res.data.user);
        return { success: true };
      }
    } catch (error: any) {
      return { success: false, message: error.response?.data?.message || 'Login failed' };
    }
  };

  const logout = () => {
    localStorage.removeItem('sftp_token');
    localStorage.removeItem('sftp_user');
    localStorage.removeItem('sftp_expires');
    setUser(null);
  };

  // Back to the login page when the time set by the administrator is over.
  useEffect(() => {
    if (!user) return;
    const expired = () => {
      logout();
      alert('หมดเวลาอยู่ในระบบ กรุณาเข้าสู่ระบบใหม่');
    };
    const claims = tokenClaims(localStorage.getItem('sftp_token'));
    const end = Number(localStorage.getItem('sftp_expires')) || (claims ? claims.exp * 1000 : 0);
    const timer = end ? window.setTimeout(expired, Math.max(0, end - Date.now())) : undefined;
    // The server has the last word: it rejects an expired token.
    let done = false;
    const interceptor = axios.interceptors.response.use(undefined, async (error) => {
      const data = error.response?.data;
      const message = data instanceof Blob ? await data.text() : data?.message;
      if (!done && error.response?.status === 403 && String(message).includes('Invalid or expired token')) {
        done = true;
        expired();
      }
      return Promise.reject(error);
    });
    return () => {
      window.clearTimeout(timer);
      axios.interceptors.response.eject(interceptor);
    };
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

const useAuth = () => useContext(AuthContext);

// --- Protected Route ---
const ProtectedRoute = ({ children, adminOnly = false }: { children: React.ReactNode, adminOnly?: boolean }) => {
  const { user, loading } = useAuth();
  if (loading) return <div>Loading...</div>;
  if (!user) return <Navigate to="/login" />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" />;
  return <>{children}</>;
};

// --- Components ---

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await login(username, password);
    if (result.success) {
      navigate('/');
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="login-container">
      <form className="login-form" onSubmit={handleSubmit}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ background: '#eff6ff', width: '60px', height: '60px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
            <Shield size={32} color="#2563eb" />
          </div>
          <h1>Work Management</h1>
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>ระบบจัดการเอกสารภายใน</p>
        </div>
        
        {error && <div className="error-message">{error}</div>}
        
        <div className="input-group">
          <User size={20} />
          <input 
            type="text" 
            placeholder="Username" 
            value={username} 
            onChange={(e) => setUsername(e.target.value)} 
            required 
          />
        </div>
        
        <div className="input-group">
          <Lock size={20} />
          <input 
            type="password" 
            placeholder="Password" 
            value={password} 
            onChange={(e) => setPassword(e.target.value)} 
            required 
          />
        </div>
        
        <button type="submit">เข้าสู่ระบบ</button>
      </form>
    </div>
  );
};

const Dashboard = () => {
  const { user, logout } = useAuth();
  const [files, setFiles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<'home' | 'workflow' | 'transfer' | 'backupStatus' | 'backupCheckDoc' | 'nutanixProtectionDoc' | 'primeraBackup' | 'prismVpc' | 'firewallUserId' | 'logStorage' | 'accessLog' | 'daily' | 'weekly' | 'nutanixReview' | 'weeklyConfig' | 'cactiReview' | 'cactiConfig' | 'firewallReview' | 'firewallConfig'>('home');

  const DONE_TREE: Record<string, string[]> = {"workflow":["accessLog","backupStatus"],"accessLog":["daily","weekly"],"backupStatus":["backupCheckDoc","nutanixProtectionDoc","primeraBackup"],"daily":["prismVpc","firewallUserId","logStorage"],"weekly":["nutanixReview","cactiReview","firewallReview"],"nutanixReview":["weeklyConfig"],"cactiReview":["cactiConfig"],"firewallReview":["firewallConfig"]};
  const doneKey = 'jobao2-done-' + (user?.username || '');
  const todayKey = today();
  const [doneMap, setDoneMap] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(doneKey) || '{}'); } catch { return {}; }
  });
  const isDone = (id: string): boolean => {
    const kids = DONE_TREE[id];
    return kids ? kids.every(isDone) : doneMap[id] === todayKey;
  };
  const toggleDone = (id: string) => {
    const next = { ...doneMap };
    if (next[id] === todayKey) delete next[id]; else next[id] = todayKey;
    setDoneMap(next);
    try { localStorage.setItem(doneKey, JSON.stringify(next)); } catch { /* ignore */ }
  };
const WORK_GROUPS: { title: string; tasks: { id: string; view: typeof activeView; label: string }[] }[] = [
    { title: 'ตรวจเช็คสถานะการสำรองข้อมูลประจำวัน', tasks: [
      { id: 'backupCheckDoc', view: 'backupCheckDoc', label: 'เอกสารตรวจเช็ค-Cohesity-NetBackup' },
      { id: 'nutanixProtectionDoc', view: 'nutanixProtectionDoc', label: 'เอกสารตรวจเช็ค-Nutanix Dataprotection' },
      { id: 'primeraBackup', view: 'primeraBackup', label: 'บันทึกการสำรองข้อมูล HPC-Primera-Storage ประจำวัน' },
    ] },
    { title: 'รายวัน', tasks: [
      { id: 'prismVpc', view: 'prismVpc', label: 'Nutanix Prism Central Virtual Private Cloud' },
      { id: 'firewallUserId', view: 'firewallUserId', label: 'เช็คสถานะประจำวัน Firewall และ USER-ID' },
      { id: 'logStorage', view: 'logStorage', label: 'ตรวจเช็คสถานะจัดเก็บ Traffice,Threat Log ประจำวัน' },
    ] },
    { title: 'รายสัปดาห์', tasks: [
      { id: 'weeklyConfig', view: 'weeklyConfig', label: 'Nutanix-Review log' },
      { id: 'cactiConfig', view: 'cactiConfig', label: 'Cacti-Review log' },
      { id: 'firewallConfig', view: 'firewallConfig', label: 'Firewall/IPS-Review log' },
    ] },
  ];
  const doneClass = (id: string) => (isDone(id) ? ' management-card-done' : '');
  const doneTick = (id: string) => {
    const leaf = !DONE_TREE[id];
    const done = isDone(id);
    return (
      <span
        className={`done-tick${done ? ' done-tick-on' : ''}${leaf ? '' : ' done-tick-auto'}`}
        role={leaf ? 'checkbox' : undefined}
        aria-checked={leaf ? done : undefined}
        aria-label={done ? 'เสร็จแล้ว' : 'ยังไม่เสร็จ'}
        title={leaf ? (done ? 'เสร็จแล้ว (กดเพื่อยกเลิก)' : 'กดเพื่อทำเครื่องหมายว่าทำเสร็จแล้ว') : (done ? 'งานในเมนูนี้เสร็จครบแล้ว' : 'ยังมีงานในเมนูนี้ที่ยังไม่เสร็จ')}
        tabIndex={leaf ? 0 : undefined}
        onClick={leaf ? (e) => { e.stopPropagation(); toggleDone(id); } : undefined}
        onKeyDown={leaf ? (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); toggleDone(id); } } : undefined}
      >
        <Check size={16} strokeWidth={3} />
      </span>
    );
  };
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [allowedUsers, setAllowedUsers] = useState<string[]>([]);
  const [showAdminPanel, setShowAdminPanel] = useState(false);

  // The pages are only state, so each one is recorded in the browser history: the browser's Back and Forward
  // buttons then move between them instead of leaving the site.
  const historyStarted = React.useRef(false);
  useEffect(() => {
    const page = { view: activeView, admin: showAdminPanel };
    const current = window.history.state?.jobaoPage;
    const state = { ...window.history.state, jobaoPage: page };
    if (!historyStarted.current) {
      historyStarted.current = true;
      window.history.replaceState(state, '');
    } else if (current?.view !== page.view || current?.admin !== page.admin) {
      window.history.pushState(state, '');
    }
  }, [activeView, showAdminPanel]);
  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      const page = event.state?.jobaoPage;
      if (!page) return;
      setActiveView(page.view);
      setShowAdminPanel(page.admin && user?.role === 'admin');
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [user]);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('user');
  const [newCanUpload, setNewCanUpload] = useState(true);

  // New state for password change
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordChangeCurrent, setPasswordChangeCurrent] = useState('');
  const [passwordChangeNew, setPasswordChangeNew] = useState('');
  const [passwordChangeConfirm, setPasswordChangeConfirm] = useState('');

  // New state for Admin Reset Password
  const [showAdminResetModal, setShowAdminResetModal] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<any>(null);
  const [adminNewPassword, setAdminNewPassword] = useState('');

  // New state for managing file
  const [editingFile, setEditingFile] = useState<any>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPermissions, setEditPermissions] = useState<string[]>([]);

  const fetchFiles = useCallback(async () => {
    try {
      const token = localStorage.getItem('sftp_token');
      const res = await axios.get(`${API_URL}/files`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setFiles(res.data);
    } catch (error) {
      console.error('Fetch files failed', error);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    if (user.role !== 'admin') return;
    try {
      const token = localStorage.getItem('sftp_token');
      const res = await axios.get(`${API_URL}/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUsers(res.data);
    } catch (error) {
      console.error('Fetch users failed', error);
    }
  }, [user.role]);

  useEffect(() => {
    Promise.all([fetchFiles(), fetchUsers()]).finally(() => setLoading(false));
  }, [fetchFiles, fetchUsers]);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordChangeNew !== passwordChangeConfirm) {
      alert('New passwords do not match');
      return;
    }
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.post(`${API_URL}/change-password`, {
        currentPassword: passwordChangeCurrent,
        newPassword: passwordChangeNew
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('Password updated successfully');
      setShowPasswordModal(false);
      setPasswordChangeCurrent('');
      setPasswordChangeNew('');
      setPasswordChangeConfirm('');
    } catch (error: any) {
      alert(error.response?.data?.message || 'Password change failed');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('allowedUsers', JSON.stringify(allowedUsers));
    
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.post(`${API_URL}/upload`, formData, {
        headers: { 
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });
      setSelectedFile(null);
      setAllowedUsers([]);
      fetchFiles();
      alert('Upload Success!');
    } catch (error) {
      alert('Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (id, name) => {
    try {
      const token = localStorage.getItem('sftp_token');
      const res = await axios.get(`${API_URL}/download/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', name);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      alert('Download failed');
    }
  };

  const handleDeleteFile = async (id) => {
    if (!confirm('Are you sure you want to delete this file?')) return;
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.delete(`${API_URL}/files/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchFiles();
    } catch (error) {
      alert('Delete failed');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.post(`${API_URL}/users`, {
        username: newUsername,
        password: newPassword,
        role: newRole,
        canUpload: newCanUpload
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNewUsername('');
      setNewPassword('');
      fetchUsers();
      alert('User created!');
    } catch (error: any) {
      alert(error.response?.data?.message || 'Create user failed');
    }
  };

  const handleDeleteUser = async (id, username) => {
    if (username === 'admin') {
      alert('คุณไม่สามารถลบ user admin ได้');
      return;
    }
    if (!confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบผู้ใช้ ${username}?`)) return;
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.delete(`${API_URL}/users/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchUsers();
    } catch (error: any) {
      const msg = error.response?.data?.message || error.response?.statusText || error.message || 'ลบผู้ใช้ไม่สำเร็จ';
      alert(`ลบผู้ใช้ไม่สำเร็จ: ${msg} (${error.response?.status || 'Network Error'})`);
    }
  };

  const toggleUploadPermission = async (id, currentStatus) => {
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.put(`${API_URL}/users/${id}/permissions`, { canUpload: !currentStatus }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchUsers();
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message;
      alert(`Failed to update permission: ${msg}`);
    }
  };

  const toggleUserRole = async (id, currentRole) => {
    if (id === user.id) {
      alert('คุณไม่สามารถเปลี่ยนสิทธิ์ของตัวเองได้');
      return;
    }
    const newRole = currentRole === 'admin' ? 'user' : 'admin';
    if (!confirm(`ต้องการเปลี่ยนสิทธิ์ผู้ใช้เป็น ${newRole} หรือไม่?`)) return;
    
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.put(`${API_URL}/users/${id}/permissions`, { role: newRole }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchUsers();
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message;
      alert(`Failed to update role: ${msg}`);
    }
  };

  const handleAdminResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser || !adminNewPassword) return;

    try {
      const token = localStorage.getItem('sftp_token');
      await axios.post(`${API_URL}/users/${resetTargetUser.id}/reset-password`, {
        newPassword: adminNewPassword
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert(`รีเซ็ตรหัสผ่านให้คุณ ${resetTargetUser.username} สำเร็จแล้ว`);
      setShowAdminResetModal(false);
      setAdminNewPassword('');
      setResetTargetUser(null);
    } catch (error: any) {
      console.error('Password reset error:', error);
      const errorMsg = error.response?.data?.message || error.message || 'การรีเซ็ตรหัสผ่านล้มเหลว';
      alert(`เกิดข้อผิดพลาด: ${errorMsg}`);
    }
  };

  const handleUpdateDetails = async () => {
    if (!editingFile) return;
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.put(`${API_URL}/files/${editingFile.id}/details`, { newName: editName, description: editDescription }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchFiles();
      setEditingFile(null);
    } catch (error) {
      alert('Update details failed');
    }
  };

  const handleUpdatePermissions = async () => {
    if (!editingFile) return;
    try {
      const token = localStorage.getItem('sftp_token');
      await axios.put(`${API_URL}/files/${editingFile.id}/permissions`, { allowedUsers: editPermissions }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchFiles();
      setEditingFile(null);
    } catch (error) {
      alert('Update permissions failed');
    }
  };

  if (loading) return <div className="dashboard-container">กำลังโหลด...</div>;

  return (
    <div className="dashboard-container">
      <header>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText color="#2563eb" /> {showAdminPanel ? 'จัดการผู้ใช้งาน' : { home: 'Work Management', transfer: 'Transfer file', backupStatus: 'ตรวจเช็คสถานะการสำรองข้อมูลประจำวัน', backupCheckDoc: 'เอกสารตรวจเช็ค-Cohesity-NetBackup', nutanixProtectionDoc: 'เอกสารตรวจเช็ค-Nutanix Dataprotection', primeraBackup: 'บันทึกการสำรองข้อมูล HPC-Primera-Storage ประจำวัน', prismVpc: 'Nutanix Prism Central Virtual Private Cloud', firewallUserId: 'เช็คสถานะประจำวัน Firewall และ USER-ID', logStorage: 'ตรวจเช็คสถานะจัดเก็บ Traffice,Threat Log ประจำวัน', accessLog: 'Review access log', daily: 'ประจำวัน', weekly: 'ประจำสัปดาห์', nutanixReview: 'Nutanix-Review log', weeklyConfig: 'กำหนดค่า-Nutanix-Review log', cactiReview: 'Cacti-Review log', cactiConfig: 'กำหนดค่า-Cacti-Review log', firewallReview: 'Firewall/IPS-Review log', firewallConfig: 'กำหนดค่า-Firewall/IPS-Review log' }[activeView]}
          </h1>
          <p style={{ color: '#64748b' }}>ยินดีต้อนรับ, <strong>{user.username}</strong> ({user.role})</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {showAdminPanel && (
            <button
              className="logout-btn"
              onClick={() => {
                setShowAdminPanel(false);
                setActiveView('home');
              }}
            >
              <ArrowRight size={18} style={{ transform: 'rotate(180deg)' }} /> หน้า Home
            </button>
          )}
          {!showAdminPanel && activeView !== 'home' && activeView !== 'transfer' && (
            <button
              className="logout-btn"
              onClick={() => setActiveView(({
                workflow: 'home',
                backupStatus: 'workflow',
                backupCheckDoc: 'backupStatus',
                nutanixProtectionDoc: 'backupStatus',
                primeraBackup: 'backupStatus',
                accessLog: 'workflow',
                daily: 'accessLog',
                prismVpc: 'daily',
                firewallUserId: 'daily',
                logStorage: 'daily',
                weekly: 'accessLog',
                nutanixReview: 'weekly',
                cactiReview: 'weekly',
                firewallReview: 'weekly',
                weeklyConfig: 'nutanixReview',
                cactiConfig: 'cactiReview',
                firewallConfig: 'firewallReview'
              } as const)[activeView as 'workflow' | 'backupStatus' | 'backupCheckDoc' | 'nutanixProtectionDoc' | 'primeraBackup' | 'prismVpc' | 'firewallUserId' | 'logStorage' | 'accessLog' | 'daily' | 'weekly' | 'nutanixReview' | 'cactiReview' | 'firewallReview' | 'weeklyConfig' | 'cactiConfig' | 'firewallConfig'])}
            >
              <ArrowRight size={18} style={{ transform: 'rotate(180deg)' }} /> ย้อนกลับ
            </button>
          )}
          {!showAdminPanel && activeView !== 'home' && (
            <button className="logout-btn" onClick={() => setActiveView('home')}>
              <ArrowRight size={18} style={{ transform: 'rotate(180deg)' }} /> หน้า Home
            </button>
          )}
          {user.role === 'admin' && (
            <button 
              className={`logout-btn ${showAdminPanel ? 'active' : ''}`} 
              onClick={() => {
                if (showAdminPanel) {
                  setShowAdminPanel(false);
                  setActiveView('transfer');
                } else {
                  setShowAdminPanel(true);
                }
              }}
              style={showAdminPanel ? { background: '#eff6ff', borderColor: '#2563eb', color: '#2563eb' } : {}}
            >
              <Users size={18} /> {showAdminPanel ? 'ดูไฟล์' : 'จัดการ User / ตั้งค่า'}
            </button>
          )}
          <button className="logout-btn" onClick={() => setShowPasswordModal(true)}>
            <Lock size={18} /> เปลี่ยนรหัสผ่าน
          </button>
          <button className="logout-btn" onClick={logout}>
            <LogOut size={18} /> ออกจากระบบ
          </button>
        </div>
      </header>

      {/* Password Change Modal */}
      {showPasswordModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: 'white', padding: '2rem', borderRadius: '12px', width: '100%', maxWidth: '400px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2>เปลี่ยนรหัสผ่าน</h2>
              <button onClick={() => setShowPasswordModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X /></button>
            </div>
            <form onSubmit={handlePasswordChange}>
              <div className="input-field" style={{ marginBottom: '1rem' }}>
                <label>รหัสผ่านปัจจุบัน</label>
                <input type="password" value={passwordChangeCurrent} onChange={e => setPasswordChangeCurrent(e.target.value)} required style={{ width: '100%' }} />
              </div>
              <div className="input-field" style={{ marginBottom: '1rem' }}>
                <label>รหัสผ่านใหม่</label>
                <input type="password" value={passwordChangeNew} onChange={e => setPasswordChangeNew(e.target.value)} required style={{ width: '100%' }} />
              </div>
              <div className="input-field" style={{ marginBottom: '1.5rem' }}>
                <label>ยืนยันรหัสผ่านใหม่</label>
                <input type="password" value={passwordChangeConfirm} onChange={e => setPasswordChangeConfirm(e.target.value)} required style={{ width: '100%' }} />
              </div>
              <button type="submit" className="add-btn" style={{ width: '100%' }}>บันทึกการเปลี่ยนแปลง</button>
              <button 
                type="button"
                onClick={() => setShowPasswordModal(false)} 
                style={{ width: '100%', marginTop: '0.5rem', background: '#f1f5f9', border: 'none', padding: '0.75rem', borderRadius: '8px', cursor: 'pointer' }}
              >
                ยกเลิก
              </button>
            </form>
          </div>
        </div>
      )}

      {showAdminPanel ? (
        <div className="admin-section">
          <AdminSettings />
          <div className="add-contact">
            <h2><UserPlus size={18} /> สร้างผู้ใช้งานใหม่</h2>
            <form onSubmit={handleCreateUser} className="form-grid">
              <div className="input-field">
                <label>Username</label>
                <input type="text" value={newUsername} onChange={e => setNewUsername(e.target.value)} required />
              </div>
              <div className="input-field">
                <label>Password</label>
                <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
              </div>
              <div className="input-field">
                <label>Role</label>
                <select value={newRole} onChange={e => setNewRole(e.target.value)}>
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="input-field">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', marginTop: '1.5rem' }}>
                  <input type="checkbox" checked={newCanUpload} onChange={e => setNewCanUpload(e.target.checked)} />
                  สามารถอัปโหลดไฟล์ได้
                </label>
              </div>
              <div className="input-field" style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="submit" className="add-btn">สร้าง User</button>
              </div>
            </form>
          </div>

          <div className="list-container">
            <h3>รายชื่อผู้ใช้งานทั้งหมด</h3>
            {users.map(u => (
              <div key={u.id} className="contact-card expanded" style={{ marginBottom: '0.5rem' }}>
                <div className="contact-main" style={{ padding: '0.75rem 1.25rem' }}>
                  <div className="name-row" style={{ marginBottom: 0 }}>
                    <span className="contact-name">{u.username}</span>
                    <span 
                      className="group-badge" 
                      style={{ cursor: u.id === user.id ? 'default' : 'pointer', opacity: u.id === user.id ? 0.7 : 1 }}
                      onClick={() => toggleUserRole(u.id, u.role)}
                      title={u.id === user.id ? 'คุณไม่สามารถเปลี่ยนสิทธิ์ตัวเองได้' : 'คลิกเพื่อเปลี่ยนสิทธิ์'}
                    >
                      {u.role}
                    </span>
                    <label className="switch" title={u.canUpload ? 'สามารถอัปโหลดได้' : 'ดาวน์โหลดได้อย่างเดียว'}>
                      <input 
                        type="checkbox" 
                        checked={u.canUpload} 
                        onChange={() => toggleUploadPermission(u.id, u.canUpload)}
                        disabled={u.role === 'admin'}
                      />
                      <span className="slider"></span>
                    </label>
                    <span style={{ fontSize: '0.8rem', color: u.canUpload ? '#22c55e' : '#ef4444' }}>
                      {u.canUpload ? 'Uploadable' : 'Download Only'}
                    </span>
                    <button 
                      className="logout-btn" 
                      style={{ marginLeft: '1rem', padding: '0.25rem 0.5rem', fontSize: '0.75rem', height: 'auto', width: 'auto' }}
                      onClick={() => {
                        setResetTargetUser(u);
                        setShowAdminResetModal(true);
                      }}
                    >
                      <Lock size={14} /> รีเซ็ตรหัส
                    </button>
                    {u.username !== 'admin' && (
                      <button 
                        className="delete-btn" 
                        style={{ marginLeft: 'auto', padding: '0.25rem', height: 'auto', width: 'auto' }}
                        onClick={() => handleDeleteUser(u.id, u.username)}
                        title="ลบผู้ใช้งาน"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>ID: {u.id}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : activeView === 'home' ? (
        <main className="home-page">
          <section className="home-welcome">
            <span className="home-eyebrow">ระบบจัดการไฟล์และข้อมูล</span>
            <h2>การจัดการ</h2>
            <p>เลือกเมนูที่ต้องการใช้งาน</p>
          </section>

          <section className="work-summary">
            <h3>สรุปงานที่เสร็จแล้วและค้างอยู่</h3>
            <div className="work-summary-grid">
              {WORK_GROUPS.map((g) => {
                const doneCount = g.tasks.filter((t) => isDone(t.id)).length;
                const all = doneCount === g.tasks.length;
                return (
                  <div key={g.title} className={`work-group${all ? ' work-group-done' : ''}`}>
                    <div className="work-group-head">
                      <strong>{g.title}</strong>
                      <span className="work-count">{doneCount}/{g.tasks.length}</span>
                    </div>
                    <ul>
                      {g.tasks.map((t) => (
                        <li key={t.id} className={isDone(t.id) ? 'work-done' : 'work-pending'}>
                          <span className="work-mark">{isDone(t.id) ? '✓' : '○'}</span>
                          <button type="button" onClick={() => setActiveView(t.view)}>{t.label}</button>
                          <em>{isDone(t.id) ? 'เสร็จแล้ว' : 'ค้างอยู่'}</em>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('workflow')}`}
              onClick={() => setActiveView('workflow')}
            >
              <span className="management-icon access-log-icon"><ClipboardList size={24} /></span>
              <span className="management-card-content">
                <strong>ดำเนินการขบวนการทำงาน</strong>
                <span>Transfer file, Backup, Restore, Review access log และตรวจเช็คสถานะการสำรองข้อมูล</span>
              </span>
              {doneTick('workflow')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'workflow' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className="management-card management-card-button transfer-card"
              onClick={() => setActiveView('transfer')}
            >
              <span className="management-icon"><Upload size={24} /></span>
              <span className="management-card-content">
                <strong>Transfer file</strong>
                <span>อัปโหลด จัดการ และดาวน์โหลดไฟล์</span>
              </span>
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>

            <article className="management-card">
              <span className="management-icon backup-icon"><Database size={24} /></span>
              <span className="management-card-content">
                <strong>Backup</strong>
                <span>สำรองไฟล์และข้อมูลสำคัญ</span>
              </span>
              <span className="management-status">เร็วๆ นี้</span>
            </article>

            <article className="management-card">
              <span className="management-icon restore-icon"><RotateCcw size={24} /></span>
              <span className="management-card-content">
                <strong>Restore</strong>
                <span>กู้คืนไฟล์จากข้อมูลสำรอง</span>
              </span>
              <span className="management-status">เร็วๆ นี้</span>
            </article>

            <button
              type="button"
              className={`management-card management-card-button${doneClass('accessLog')}`}
              onClick={() => setActiveView('accessLog')}
            >
              <span className="management-icon access-log-icon"><ClipboardList size={24} /></span>
              <span className="management-card-content">
                <strong>Review access log</strong>
                <span>ตรวจสอบประวัติการเข้าถึงระบบ</span>
              </span>
              {doneTick('accessLog')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>

            <button
              type="button"
              className={`management-card management-card-button${doneClass('backupStatus')}`}
              onClick={() => setActiveView('backupStatus')}
            >
              <span className="management-icon backup-icon"><Database size={24} /></span>
              <span className="management-card-content">
                <strong>ตรวจเช็คสถานะการสำรองข้อมูลประจำวัน</strong>
                <span>ตรวจสอบผลการสำรองข้อมูล</span>
              </span>
              {doneTick('backupStatus')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'backupStatus' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('backupCheckDoc')}`}
              onClick={() => setActiveView('backupCheckDoc')}
            >
              <span className="management-icon backup-icon"><FileText size={24} /></span>
              <span className="management-card-content">
                <strong>เอกสารตรวจเช็ค-Cohesity-NetBackup</strong>
                <span>สร้างเอกสารผลการตรวจสอบการสำรองข้อมูลประจำวัน DOCX / PDF</span>
              </span>
              {doneTick('backupCheckDoc')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>

            <button
              type="button"
              className={`management-card management-card-button${doneClass('nutanixProtectionDoc')}`}
              onClick={() => setActiveView('nutanixProtectionDoc')}
            >
              <span className="management-icon backup-icon"><FileText size={24} /></span>
              <span className="management-card-content">
                <strong>เอกสารตรวจเช็ค-Nutanix Dataprotection</strong>
                <span>สร้างเอกสารผลการตรวจสอบ Data Protection ของ Nutanix DOCX / PDF</span>
              </span>
              {doneTick('nutanixProtectionDoc')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>

            <button
              type="button"
              className={`management-card management-card-button${doneClass('primeraBackup')}`}
              onClick={() => setActiveView('primeraBackup')}
            >
              <span className="management-icon backup-icon"><Database size={24} /></span>
              <span className="management-card-content">
                <strong>บันทึกการสำรองข้อมูล HPC-Primera-Storage ประจำวัน</strong>
                <span>บันทึกผลการสำรองข้อมูลของ HPC-Primera-Storage ประจำวัน</span>
              </span>
              {doneTick('primeraBackup')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'primeraBackup' ? (
        <main className="home-page">
          <section className="work-summary">
            <h3>บันทึกการสำรองข้อมูล HPC-Primera-Storage ประจำวัน</h3>
            <p>ยังไม่ได้กำหนดรายการบันทึกของหน้านี้</p>
          </section>
        </main>
      ) : activeView === 'nutanixProtectionDoc' ? (
        <BackupCheck kind="nutanix" key="nutanix-protection" />
      ) : activeView === 'backupCheckDoc' ? (
        <BackupCheck kind="netbackup" key="netbackup" />
      ) : activeView === 'accessLog' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('daily')}`}
              onClick={() => setActiveView('daily')}
            >
              <span className="management-icon access-log-icon"><CalendarDays size={24} /></span>
              <span className="management-card-content">
                <strong>ประจำวัน</strong>
                <span>การตรวจสอบประจำวัน</span>
              </span>
              {doneTick('daily')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
            <button
              type="button"
              className={`management-card management-card-button${doneClass('weekly')}`}
              onClick={() => setActiveView('weekly')}
            >
              <span className="management-icon access-log-icon"><CalendarDays size={24} /></span>
              <span className="management-card-content">
                <strong>ประจำสัปดาห์</strong>
                <span>ตรวจสอบสถานะระบบ Nutanix Cluster และสร้างเอกสาร DOCX / PDF</span>
              </span>
              {doneTick('weekly')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'daily' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('prismVpc')}`}
              onClick={() => setActiveView('prismVpc')}
            >
              <span className="management-icon access-log-icon"><ClipboardList size={24} /></span>
              <span className="management-card-content">
                <strong>Nutanix Prism Central Virtual Private Cloud</strong>
                <span>ตรวจสอบ Nutanix Prism Central Virtual Private Cloud ประจำวัน</span>
              </span>
              {doneTick('prismVpc')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
            <button
              type="button"
              className={`management-card management-card-button${doneClass('firewallUserId')}`}
              onClick={() => setActiveView('firewallUserId')}
            >
              <span className="management-icon access-log-icon"><Shield size={24} /></span>
              <span className="management-card-content">
                <strong>เช็คสถานะประจำวัน Firewall และ USER-ID</strong>
                <span>ตรวจสอบสถานะ Firewall และ USER-ID ประจำวัน</span>
              </span>
              {doneTick('firewallUserId')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
            <button
              type="button"
              className={`management-card management-card-button${doneClass('logStorage')}`}
              onClick={() => setActiveView('logStorage')}
            >
              <span className="management-icon access-log-icon"><Database size={24} /></span>
              <span className="management-card-content">
                <strong>ตรวจเช็คสถานะจัดเก็บ Traffice,Threat Log ประจำวัน</strong>
                <span>ตรวจสอบการส่งและจัดเก็บ Log จาก Firewall ที่ Server 10.8.8.100</span>
              </span>
              {doneTick('logStorage')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'prismVpc' ? (
        <PrismVpc />
      ) : activeView === 'firewallUserId' ? (
        <FirewallDaily />
      ) : activeView === 'logStorage' ? (
        <LogStorage />
      ) : activeView === 'weekly' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('nutanixReview')}`}
              onClick={() => setActiveView('nutanixReview')}
            >
              <span className="management-icon access-log-icon"><ClipboardList size={24} /></span>
              <span className="management-card-content">
                <strong>Nutanix-Review log</strong>
                <span>เมนูตรวจสอบและกำหนดค่ารายงาน Nutanix</span>
                <span>กำหนดการ: ทำทุกวัน จันทร์</span>
              </span>
              {doneTick('nutanixReview')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
            <button
              type="button"
              className={`management-card management-card-button${doneClass('cactiReview')}`}
              onClick={() => setActiveView('cactiReview')}
            >
              <span className="management-icon access-log-icon"><ClipboardList size={24} /></span>
              <span className="management-card-content">
                <strong>Cacti-Review log</strong>
                <span>เมนูตรวจสอบและกำหนดค่ารายงาน Cacti</span>
                <span>กำหนดการ: ทำทุกวันอังคาร</span>
              </span>
              {doneTick('cactiReview')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
            <button
              type="button"
              className={`management-card management-card-button${doneClass('firewallReview')}`}
              onClick={() => setActiveView('firewallReview')}
            >
              <span className="management-icon access-log-icon"><ClipboardList size={24} /></span>
              <span className="management-card-content">
                <strong>Firewall/IPS-Review log</strong>
                <span>เมนูการตรวจสอบและกำหนดค่ารายงาน Firewall/IPS</span>
                <span>กำหนดการ: ทำทุกวันศุกร์</span>
              </span>
              {doneTick('firewallReview')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'nutanixReview' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('weeklyConfig')}`}
              onClick={() => setActiveView('weeklyConfig')}
            >
              <span className="management-icon access-log-icon"><FileText size={24} /></span>
              <span className="management-card-content">
                <strong>กำหนดค่า-Nutanix-Review log</strong>
                <span>กำหนดข้อมูลและสร้างรายงานตรวจสอบ Nutanix</span>
              </span>
              {doneTick('weeklyConfig')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'cactiReview' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('cactiConfig')}`}
              onClick={() => setActiveView('cactiConfig')}
            >
              <span className="management-icon access-log-icon"><FileText size={24} /></span>
              <span className="management-card-content">
                <strong>กำหนดค่า-Cacti-Review log</strong>
                <span>เปิดฟอร์มรายงานที่มีอยู่ชั่วคราว</span>
              </span>
              {doneTick('cactiConfig')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'firewallReview' ? (
        <main className="home-page">
          <div className="management-grid">
            <button
              type="button"
              className={`management-card management-card-button${doneClass('firewallConfig')}`}
              onClick={() => setActiveView('firewallConfig')}
            >
              <span className="management-icon access-log-icon"><FileText size={24} /></span>
              <span className="management-card-content">
                <strong>กำหนดค่า-Firewall/IPS-Review log</strong>
                <span>กำหนดข้อมูลและสร้างรายงานตรวจสอบ Firewall/IPS</span>
              </span>
              {doneTick('firewallConfig')}
              <span className="management-card-action"><ArrowRight size={20} /></span>
            </button>
          </div>
        </main>
      ) : activeView === 'weeklyConfig' ? (
        <WeeklyReport showNccMail key="nutanix" />
      ) : activeView === 'cactiConfig' ? (
        <WeeklyReport kind="cacti" key="cacti" />
      ) : activeView === 'firewallConfig' ? (
        <WeeklyReport kind="firewall" key="firewall" />
      ) : (
        <main>
          {(user.role === 'admin' || user.canUpload) && (
            <div className="add-contact">
              <h2><Upload size={18} /> อัปโหลดเอกสารใหม่</h2>
              <form onSubmit={handleUpload}>
                <div className="form-grid">
                  <div className="input-field full-width">
                    <label>เลือกไฟล์</label>
                    <input 
                      type="file" 
                      onChange={e => setSelectedFile(e.target.files ? e.target.files[0] : null)} 
                      required 
                    />
                  </div>
                  {user.role === 'admin' && (
                    <div className="input-field full-width">
                      <label>กำหนดสิทธิ์การเห็นไฟล์ (เลือกผู้ใช้)</label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                        {users.filter(u => u.id !== user.id).map(u => (
                          <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', background: '#f8fafc', padding: '0.3rem 0.6rem', borderRadius: '4px', cursor: 'pointer' }}>
                            <input 
                              type="checkbox" 
                              checked={allowedUsers.includes(u.id)} 
                              onChange={(e) => {
                                if (e.target.checked) setAllowedUsers([...allowedUsers, u.id]);
                                else setAllowedUsers(allowedUsers.filter(id => id !== u.id));
                              }}
                            />
                            {u.username}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <button type="submit" className="add-btn" disabled={uploading}>
                  {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดไฟล์'}
                </button>
              </form>
            </div>
          )}

          <div className="list-header">
            <h3>รายการเอกสารที่เข้าถึงได้ ({files.length})</h3>
          </div>

          <div className="list-container">
            {files.length === 0 ? (
              <div className="empty-state">
                <FileIcon size={48} style={{ opacity: 0.2, marginBottom: '1rem' }} />
                <p>ไม่พบรายการไฟล์</p>
              </div>
            ) : (
              files.map(file => (
                <div key={file.id} className="contact-card expanded">
                  <div className="contact-main">
                    <div className="contact-info">
                      <div className="name-row">
                        <span className="contact-name">{file.originalName}</span>
                        {file.uploadedBy === user.id && <span className="group-badge" style={{ background: '#f0fdf4', color: '#166534', borderColor: '#dcfce7' }}>Owner</span>}
                      </div>
                      {file.description && (
                        <p style={{ margin: '0.25rem 0 0.5rem', fontSize: '0.85rem', color: '#475569' }}>
                          <FileText size={12} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }}/> 
                          {file.description}
                        </p>
                      )}
                      <div className="details-grid">
                        <span className="contact-phone">
                          <Settings size={14} /> {(file.size / 1024).toFixed(2)} KB
                        </span>
                        <span className="contact-phone">
                          <User size={14} /> Uploaded by: {file.uploadedByName}
                        </span>
                        <span className="contact-phone">
                          <Search size={14} /> {new Date(file.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      {(user.role === 'admin' || file.uploadedBy === user.id) && (
                        <button 
                          className="logout-btn" 
                          style={{ background: '#f8fafc' }}
                          onClick={() => {
                            setEditingFile(file);
                            setEditName(file.originalName);
                            setEditDescription(file.description || '');
                            setEditPermissions(file.allowedUsers || []);
                          }}
                        >
                          <Edit2 size={16} />
                        </button>
                      )}
                      <button 
                        className="logout-btn" 
                        style={{ background: '#eff6ff', color: '#2563eb', borderColor: '#dbeafe' }}
                        onClick={() => handleDownload(file.id, file.originalName)}
                      >
                        <Download size={16} />
                      </button>
                      {(user.role === 'admin' || file.uploadedBy === user.id) && (
                        <button 
                          className="delete-btn"
                          onClick={() => handleDeleteFile(file.id)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </main>
      )}

      {/* Admin Reset Password Modal */}
      {showAdminResetModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: 'white', padding: '2rem', borderRadius: '12px', width: '100%', maxWidth: '400px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2>รีเซ็ตรหัสผ่าน</h2>
              <button onClick={() => setShowAdminResetModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X /></button>
            </div>
            <p style={{ marginBottom: '1rem', color: '#64748b' }}>ตั้งรหัสผ่านใหม่สำหรับผู้ใช้: <strong>{resetTargetUser?.username}</strong></p>
            <form onSubmit={handleAdminResetPassword}>
              <div className="input-field" style={{ marginBottom: '1.5rem' }}>
                <label>รหัสผ่านใหม่</label>
                <input 
                  type="password" 
                  value={adminNewPassword} 
                  onChange={e => setAdminNewPassword(e.target.value)} 
                  required 
                  style={{ width: '100%' }} 
                  placeholder="อย่างน้อย 4 ตัวอักษร"
                />
              </div>
              <button type="submit" className="add-btn" style={{ width: '100%' }}>ยืนยันการรีเซ็ต</button>
              <button 
                type="button"
                onClick={() => setShowAdminResetModal(false)} 
                style={{ width: '100%', marginTop: '0.5rem', background: '#f1f5f9', border: 'none', padding: '0.75rem', borderRadius: '8px', cursor: 'pointer' }}
              >
                ยกเลิก
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Management Modal */}
      {editingFile && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: 'white', padding: '2rem', borderRadius: '12px', width: '100%', maxWidth: '500px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2>จัดการไฟล์</h2>
              <button onClick={() => setEditingFile(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X /></button>
            </div>

            <div className="input-field" style={{ marginBottom: '1rem' }}>
              <label>ชื่อไฟล์ที่แสดง (รองรับภาษาไทย)</label>
              <input 
                type="text" 
                value={editName} 
                onChange={e => setEditName(e.target.value)} 
                style={{ width: '100%', marginTop: '0.5rem' }}
              />
            </div>

            {user.role === 'admin' && (
              <div className="input-field" style={{ marginBottom: '1.5rem' }}>
                <label>รายละเอียดเพิ่มเติม (ทุกคนสามารถมองเห็นได้)</label>
                <textarea 
                  value={editDescription} 
                  onChange={e => setEditDescription(e.target.value)} 
                  style={{ width: '100%', marginTop: '0.5rem', padding: '0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', minHeight: '80px', fontFamily: 'inherit', resize: 'vertical' }}
                  placeholder="ระบุรายละเอียดของไฟล์..."
                />
              </div>
            )}
            
            <button className="add-btn" style={{ width: '100%', marginBottom: '1.5rem' }} onClick={handleUpdateDetails}>
              บันทึกรายละเอียดไฟล์
            </button>

            {user.role === 'admin' && (
              <div className="input-field" style={{ borderTop: '1px solid #e2e8f0', paddingTop: '1.5rem' }}>
                <label>กำหนดสิทธิ์ผู้เข้าถึงไฟล์</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem', marginBottom: '1rem' }}>
                  {users.filter(u => u.id !== user.id).map(u => (
                    <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', background: '#f8fafc', padding: '0.3rem 0.6rem', borderRadius: '4px', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={editPermissions.includes(u.id)} 
                        onChange={(e) => {
                          if (e.target.checked) setEditPermissions([...editPermissions, u.id]);
                          else setEditPermissions(editPermissions.filter(id => id !== u.id));
                        }}
                      />
                      {u.username}
                    </label>
                  ))}
                </div>
                <button className="add-btn" onClick={handleUpdatePermissions}>บันทึกสิทธิ์</button>
              </div>
            )}

            <button 
              onClick={() => setEditingFile(null)} 
              style={{ width: '100%', marginTop: '1rem', background: '#f1f5f9', border: 'none', padding: '0.75rem', borderRadius: '8px', cursor: 'pointer' }}
            >
              ปิด
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const App = () => {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          } />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
};

export default App;
