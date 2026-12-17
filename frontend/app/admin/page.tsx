'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AppLayout from '../components/layout/AppLayout';
import Modal from '../components/ui/Modal';
import { Input, Select, Button } from '../components/ui/FormComponents';
import api from "@/utils/api";
import ProtectedRoute from "../components/ProtectedRoute";


interface UserItem {
  id: number;
  name: string;
  username: string;
  email: string;
  status: string; // 'pending' | 'approved'
  is_active: boolean;
  role: string | null;
  role_id: number | null;
  created_at: string | null;
}

interface CurrentUser {
  id: number;
  name: string;
  username: string;
  email: string;
  role: string;
}

export default function SuperAdminDashboard() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [roles, setRoles] = useState<{ id: number; name: string; description: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'deactivated'>('all');
  const [selectedRoles, setSelectedRoles] = useState<{ [userId: number]: string }>({});
  const [actionLoading, setActionLoading] = useState<{ [userId: number]: boolean }>({});
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    role_name: '',
    is_active: true,
  });
  const [addErrors, setAddErrors] = useState<{
    name?: string;
    username?: string;
    email?: string;
    password?: string;
  }>({});
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [updatingUser, setUpdatingUser] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    role_name: '',
    is_active: true,
  });
  const [editErrors, setEditErrors] = useState<{
    name?: string;
    username?: string;
    email?: string;
    password?: string;
  }>({});

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const openAddModal = () => {
    setAddForm({
      name: '',
      username: '',
      email: '',
      password: '',
      role_name: roles[0]?.name || '',
      is_active: true,
    });
    setAddErrors({});
    setShowAddModal(true);
  };

  const handleCreateUser = async () => {
    const errors: { name?: string; username?: string; email?: string; password?: string } = {};
    if (!addForm.name.trim()) errors.name = 'Full name is required.';
    if (!addForm.username.trim()) errors.username = 'Username is required.';
    if (!addForm.email.trim()) {
      errors.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addForm.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!addForm.password || addForm.password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    if (Object.keys(errors).length > 0) {
      setAddErrors(errors);
      return;
    }

    setCreatingUser(true);
    try {
      const payload = {
        name: addForm.name.trim(),
        username: addForm.username.trim(),
        email: addForm.email.trim(),
        password: addForm.password,
        role_name: addForm.role_name || undefined,
        is_active: addForm.is_active,
      };
      const res = await api.post(`${API_BASE_URL}/admin/users`, payload);
      const created: UserItem | undefined = res.data?.user;
      if (created) {
        setUsers((prev) => [created, ...prev]);
        setSelectedRoles((prev) => ({
          ...prev,
          [created.id]: created.role || 'Content Manager',
        }));
      } else {
        await fetchData();
      }
      setShowAddModal(false);
      showToast(res.data?.message || 'User created successfully!', 'success');
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { detail?: string } }; message?: string };
      showToast(axiosErr.response?.data?.detail || axiosErr.message || 'Failed to create user.', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const openEditModal = (user: UserItem) => {
    setEditingUser(user);
    setEditForm({
      name: user.name || '',
      username: user.username || '',
      email: user.email || '',
      password: '',
      role_name: user.role || '',
      is_active: user.is_active,
    });
    setEditErrors({});
  };

  const handleUpdateUser = async () => {
    if (!editingUser) return;

    const errors: { name?: string; username?: string; email?: string; password?: string } = {};
    if (!editForm.name.trim()) errors.name = 'Full name is required.';
    if (!editForm.username.trim()) errors.username = 'Username is required.';
    if (!editForm.email.trim()) {
      errors.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editForm.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (editForm.password && editForm.password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }

    setUpdatingUser(true);
    try {
      const isSelf = editingUser.id === currentUser?.id || editingUser.username === 'admin';
      const payload: {
        name: string;
        username: string;
        email: string;
        password?: string;
        role_name?: string;
        is_active?: boolean;
      } = {
        name: editForm.name.trim(),
        username: editForm.username.trim(),
        email: editForm.email.trim(),
      };
      if (editForm.password) {
        payload.password = editForm.password;
      }
      if (!isSelf) {
        payload.role_name = editForm.role_name;
        payload.is_active = editForm.is_active;
      }

      const res = await api.put(`${API_BASE_URL}/admin/users/${editingUser.id}`, payload);
      const updated: UserItem | undefined = res.data?.user;
      if (updated) {
        setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
        setSelectedRoles((prev) => ({
          ...prev,
          [updated.id]: updated.role || 'Content Manager',
        }));
        if (currentUser && updated.id === currentUser.id) {
          const updatedCurrentUser = {
            ...currentUser,
            name: updated.name,
            username: updated.username,
            email: updated.email,
          };
          setCurrentUser(updatedCurrentUser);
          localStorage.setItem('user', JSON.stringify(updatedCurrentUser));
        }
      } else {
        await fetchData();
      }
      setEditingUser(null);
      showToast(res.data?.message || 'User updated successfully!', 'success');
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { detail?: string } }; message?: string };
      showToast(axiosErr.response?.data?.detail || axiosErr.message || 'Failed to update user.', 'error');
    } finally {
      setUpdatingUser(false);
    }
  };

   const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000/api';

  // 1. Check auth & permissions
  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (!stored) {
      router.push('/login');
      return;
    }

    try {
      const parsed: CurrentUser = JSON.parse(stored);
      if (parsed.role !== 'Super Admin' && parsed.role !== 'Administrator') {
        router.push('/dashboard');
        return;
      }
      setCurrentUser(parsed);
    } catch {
      router.push('/login');
    }
  }, [router]);

  // 2. Fetch users and available roles
  const fetchData = async () => {
    try {
      setLoading(true);
      const [usersRes, rolesRes] = await Promise.all([
        api.get(`${API_BASE_URL}/admin/users`),
        api.get(`${API_BASE_URL}/roles`),
      ]);

      //if (usersRes.ok && rolesRes.ok) {
        const usersData: UserItem[] = usersRes.data;
        const rolesData = rolesRes.data;

        setUsers(usersData);
        setRoles(rolesData);

        // Pre-populate dropdown role selections with their current role or default to 'Content Manager'
        const initialRoles: { [id: number]: string } = {};
        usersData.forEach((u) => {
          initialRoles[u.id] = u.role || 'Content Manager';
        });
        setSelectedRoles(initialRoles);
      // } else {
      //   showToast('Failed to load user management data', 'error');
      // }
    } catch {
      showToast('Network error while connecting to server', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchData();
    }
  }, [currentUser]);

  // Handle role assignment and approval (Goal 5)
  const handleAssignRole = async (user: UserItem) => {
    const roleToAssign = selectedRoles[user.id] || 'Content Manager';
    setActionLoading((prev) => ({ ...prev, [user.id]: true }));

    try {
      const res = await fetch(`${API_BASE_URL}/admin/users/${user.id}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_name: roleToAssign }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to update role');
      }

      showToast(`Assigned role "${roleToAssign}" and approved ${user.name}!`, 'success');
      
      // Update local state
      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id ? { ...u, role: roleToAssign, status: 'approved' } : u
        )
      );
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading((prev) => ({ ...prev, [user.id]: false }));
    }
  };

  // Handle deactivate / reactivate user (Goal 7)
  const handleToggleStatus = async (user: UserItem) => {
    const newActiveState = !user.is_active;
    setActionLoading((prev) => ({ ...prev, [user.id]: true }));

    try {
      const res = await fetch(`${API_BASE_URL}/admin/users/${user.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: newActiveState }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Failed to update user status');
      }

      showToast(
        `User ${user.name} has been ${newActiveState ? 'reactivated' : 'deactivated'}.`,
        'success'
      );

      // Update local state
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, is_active: newActiveState } : u))
      );
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading((prev) => ({ ...prev, [user.id]: false }));
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    router.push('/login');
  };

  // Statistics calculation
  const totalCount = users.length;
  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const activeCount = users.filter((u) => u.is_active && u.status === 'approved').length;
  const deactivatedCount = users.filter((u) => !u.is_active).length;

  // Filtered users list
  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.username.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (statusFilter === 'pending') return u.status === 'pending';
    if (statusFilter === 'approved') return u.status === 'approved' && u.is_active;
    if (statusFilter === 'deactivated') return !u.is_active;
    return true;
  });

  if (!currentUser) {
    return (
      <div className="auth-container">
        <p style={{ color: 'var(--text-muted)' }}>Verifying administrative access...</p>
      </div>
    );
  }

  return (
    <ProtectedRoute>
    <AppLayout title="User Management & Approvals">
      {/* Main Admin Dashboard Container */}
      <div className="admin-container" style={{ margin: 0, maxWidth: '100%', padding: 0 }}>
        {/* Header Title Row */}
        <div className="admin-header-row">
          <div className="admin-title-area">
            <h1>User Management & Approvals</h1>
            <p>
              Review pending registrations, assign roles (Administrator, Content Manager, Report Viewer), and control account status.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'center' }}>
            <button
              onClick={openAddModal}
              className="btn-sm"
              style={{
                background: 'var(--primary, #4f46e5)',
                border: '1px solid var(--primary, #4f46e5)',
                color: '#ffffff',
                fontWeight: 600,
              }}
            >
              + Add User
            </button>
            <button
              onClick={fetchData}
              className="btn-sm"
              style={{
                background: 'var(--card-bg)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-main)',
              }}
            >
              &#x21bb; Refresh Data
            </button>
          </div>
        </div>

        {/* 4 Summary Stat Cards */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-info">
              <div className="stat-label">Total Users</div>
              <div className="stat-value">{totalCount}</div>
            </div>
            <div className="stat-icon icon-blue">👥</div>
          </div>

          <div
            className="stat-card"
            style={{
              borderColor: pendingCount > 0 ? '#fde68a' : 'var(--border-color)',
              backgroundColor: pendingCount > 0 ? '#fffef7' : 'var(--card-bg)',
            }}
          >
            <div className="stat-info">
              <div className="stat-label">Pending Approval</div>
              <div
                className="stat-value"
                style={{ color: pendingCount > 0 ? '#d97706' : 'var(--text-main)' }}
              >
                {pendingCount}
              </div>
            </div>
            <div className="stat-icon icon-amber">⏳</div>
          </div>

          <div className="stat-card">
            <div className="stat-info">
              <div className="stat-label">Active Users</div>
              <div className="stat-value">{activeCount}</div>
            </div>
            <div className="stat-icon icon-emerald">✓</div>
          </div>

          <div className="stat-card">
            <div className="stat-info">
              <div className="stat-label">Deactivated</div>
              <div className="stat-value">{deactivatedCount}</div>
            </div>
            <div className="stat-icon icon-rose">⛔</div>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="filter-bar">
          <div className="search-box">
            <svg
              className="search-icon-svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="search-input"
              placeholder="Search by name, email, or username..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="tab-pills">
            <button
              className={`tab-pill ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              All ({totalCount})
            </button>
            <button
              className={`tab-pill ${statusFilter === 'pending' ? 'active' : ''}`}
              onClick={() => setStatusFilter('pending')}
            >
              Pending Approval ({pendingCount})
            </button>
            <button
              className={`tab-pill ${statusFilter === 'approved' ? 'active' : ''}`}
              onClick={() => setStatusFilter('approved')}
            >
              Approved ({activeCount})
            </button>
            <button
              className={`tab-pill ${statusFilter === 'deactivated' ? 'active' : ''}`}
              onClick={() => setStatusFilter('deactivated')}
            >
              Deactivated ({deactivatedCount})
            </button>
          </div>
        </div>

        {/* Table Card */}
        <div className="table-card">
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading users...
            </div>
          ) : filteredUsers.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No users match the current filter criteria.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User Details</th>
                    <th>Account Status</th>
                    <th>Current Role</th>
                    <th>Assign / Change Role</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => {
                    const isSelf = user.id === currentUser.id || user.username === 'admin';
                    const isPending = user.status === 'pending';
                    const isDeactivated = !user.is_active;

                    return (
                      <tr
                        key={user.id}
                        style={{
                          backgroundColor: isPending ? 'rgba(254, 243, 199, 0.25)' : undefined,
                        }}
                      >
                        {/* User Cell */}
                        <td>
                          <div className="user-cell">
                            <div className="user-avatar">
                              {user.name ? user.name.charAt(0).toUpperCase() : 'U'}
                            </div>
                            <div>
                              <div className="user-info-name">
                                {user.name}{' '}
                                {isSelf && (
                                  <span style={{ fontSize: '0.75rem', color: 'var(--primary-color)' }}>
                                    (You)
                                  </span>
                                )}
                              </div>
                              <div className="user-info-sub">{user.email}</div>
                              <div
                                style={{
                                  fontSize: '0.725rem',
                                  color: 'var(--text-muted)',
                                  marginTop: '2px',
                                }}
                              >
                                @{user.username}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Status Badge */}
                        <td>
                          {isDeactivated ? (
                            <span className="badge badge-deactivated">
                              <span className="badge-dot" /> Deactivated
                            </span>
                          ) : isPending ? (
                            <span className="badge badge-pending">
                              <span className="badge-dot" /> Pending Approval
                            </span>
                          ) : (
                            <span className="badge badge-approved">
                              <span className="badge-dot" /> Approved
                            </span>
                          )}
                        </td>

                        {/* Current Role */}
                        <td>
                          {user.role ? (
                            <span className="badge badge-role">{user.role}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                              <em>None (Unassigned)</em>
                            </span>
                          )}
                        </td>

                        {/* Assign Role Dropdown (Goal 5) */}
                        <td>
                          <select
                            className="role-select"
                            value={selectedRoles[user.id] || (user.role || 'Content Manager')}
                            onChange={(e) =>
                              setSelectedRoles({ ...selectedRoles, [user.id]: e.target.value })
                            }
                            disabled={isSelf || actionLoading[user.id]}
                          >                           
                              {/* Dynamic role mapping */}
                              {roles.map((role) => (
                                <option key={role.id} value={role.name}>
                                  {role.name}
                                </option>
                              ))}
                          </select>
                        </td>

                        {/* Actions (Goal 5 & 7) */}
                        <td>
                          <div
                            className="table-actions"
                            style={{ justifyContent: 'flex-end' }}
                          >
                            {/* Approve & Save Role Button */}
                            <button
                              className="btn-sm btn-approve"
                              onClick={() => handleAssignRole(user)}
                              disabled={isSelf || actionLoading[user.id]}
                              title="Assign role and approve user"
                            >
                              {actionLoading[user.id] ? (
                                'Saving...'
                              ) : isPending ? (
                                '✓ Approve & Assign'
                              ) : (
                                'Save Role'
                              )}
                            </button>

                            {/* Edit User Button */}
                            <button
                              className="btn-sm"
                              onClick={() => openEditModal(user)}
                              disabled={actionLoading[user.id]}
                              title="Edit user details"
                              style={{
                                background: 'var(--card-bg)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-main)',
                              }}
                            >
                              Edit
                            </button>

                            {/* Deactivate / Reactivate Button */}
                            {!isSelf && (
                              <button
                                className={`btn-sm ${
                                  user.is_active ? 'btn-deactivate' : 'btn-reactivate'
                                }`}
                                onClick={() => handleToggleStatus(user)}
                                disabled={actionLoading[user.id]}
                              >
                                {user.is_active ? 'Deactivate' : 'Reactivate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add User Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => !creatingUser && setShowAddModal(false)}
        title="Add New User"
        maxWidth="max-w-4xl"
        footer={
          <>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setShowAddModal(false)}
              disabled={creatingUser}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={handleCreateUser}
              disabled={creatingUser}
              className="w-full sm:w-auto"
            >
              {creatingUser ? 'Creating...' : 'Create User'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            id="add-user-name"
            label="Full Name *"
            placeholder="e.g. Jane Doe"
            value={addForm.name}
            onChange={(e) => {
              setAddForm((prev) => ({ ...prev, name: e.target.value }));
              if (addErrors.name) setAddErrors((prev) => ({ ...prev, name: undefined }));
            }}
            error={addErrors.name}
          />
          <Input
            id="add-user-username"
            label="Username *"
            placeholder="e.g. janedoe"
            value={addForm.username}
            onChange={(e) => {
              setAddForm((prev) => ({ ...prev, username: e.target.value }));
              if (addErrors.username) setAddErrors((prev) => ({ ...prev, username: undefined }));
            }}
            error={addErrors.username}
          />
          <Input
            id="add-user-email"
            label="Email Address *"
            type="email"
            placeholder="e.g. jane@example.com"
            value={addForm.email}
            onChange={(e) => {
              setAddForm((prev) => ({ ...prev, email: e.target.value }));
              if (addErrors.email) setAddErrors((prev) => ({ ...prev, email: undefined }));
            }}
            error={addErrors.email}
          />
          <Input
            id="add-user-password"
            label="Password *"
            type="password"
            placeholder="Minimum 6 characters"
            value={addForm.password}
            onChange={(e) => {
              setAddForm((prev) => ({ ...prev, password: e.target.value }));
              if (addErrors.password) setAddErrors((prev) => ({ ...prev, password: undefined }));
            }}
            error={addErrors.password}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="add-user-role"
              label="Role"
              value={addForm.role_name}
              onChange={(e) => setAddForm((prev) => ({ ...prev, role_name: e.target.value }))}
            >
              <option value="">No role assigned</option>
              {roles.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select
              id="add-user-status"
              label="Account Status"
              value={addForm.is_active ? 'active' : 'inactive'}
              onChange={(e) => setAddForm((prev) => ({ ...prev, is_active: e.target.value === 'active' }))}
            >
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
            </Select>
          </div>
        </div>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        isOpen={Boolean(editingUser)}
        onClose={() => !updatingUser && setEditingUser(null)}
        title={`Edit User${editingUser ? `: ${editingUser.name}` : ''}`}
        maxWidth="max-w-4xl"
        footer={
          <>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setEditingUser(null)}
              disabled={updatingUser}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={handleUpdateUser}
              disabled={updatingUser}
              className="w-full sm:w-auto"
            >
              {updatingUser ? 'Saving...' : 'Save Changes'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            id="edit-user-name"
            label="Full Name *"
            placeholder="e.g. Jane Doe"
            value={editForm.name}
            onChange={(e) => {
              setEditForm((prev) => ({ ...prev, name: e.target.value }));
              if (editErrors.name) setEditErrors((prev) => ({ ...prev, name: undefined }));
            }}
            error={editErrors.name}
          />
          <Input
            id="edit-user-username"
            label="Username *"
            placeholder="e.g. janedoe"
            value={editForm.username}
            onChange={(e) => {
              setEditForm((prev) => ({ ...prev, username: e.target.value }));
              if (editErrors.username) setEditErrors((prev) => ({ ...prev, username: undefined }));
            }}
            error={editErrors.username}
          />
          <Input
            id="edit-user-email"
            label="Email Address *"
            type="email"
            placeholder="e.g. jane@example.com"
            value={editForm.email}
            onChange={(e) => {
              setEditForm((prev) => ({ ...prev, email: e.target.value }));
              if (editErrors.email) setEditErrors((prev) => ({ ...prev, email: undefined }));
            }}
            error={editErrors.email}
          />
          <Input
            id="edit-user-password"
            label="New Password (optional)"
            type="password"
            placeholder="Leave blank to keep current password"
            value={editForm.password}
            onChange={(e) => {
              setEditForm((prev) => ({ ...prev, password: e.target.value }));
              if (editErrors.password) setEditErrors((prev) => ({ ...prev, password: undefined }));
            }}
            error={editErrors.password}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="edit-user-role"
              label="Role"
              value={editForm.role_name}
              onChange={(e) => setEditForm((prev) => ({ ...prev, role_name: e.target.value }))}
              disabled={Boolean(
                editingUser && (editingUser.id === currentUser.id || editingUser.username === 'admin')
              )}
            >
              <option value="">No role assigned</option>
              {roles.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select
              id="edit-user-status"
              label="Account Status"
              value={editForm.is_active ? 'active' : 'inactive'}
              onChange={(e) => setEditForm((prev) => ({ ...prev, is_active: e.target.value === 'active' }))}
              disabled={Boolean(
                editingUser && (editingUser.id === currentUser.id || editingUser.username === 'admin')
              )}
            >
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
            </Select>
          </div>
        </div>
      </Modal>

      {/* Floating Toast Notification */}
      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>
            <span>{toast.type === 'success' ? '✓' : '⚠️'}</span>
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </AppLayout>
    </ProtectedRoute>
  );
}
