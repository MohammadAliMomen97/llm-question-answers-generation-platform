import { useState, useEffect } from 'react'
import { usersService } from '../services'
import { useAuth } from '../context/AuthContext'
import type { User } from '../types'

export default function UsersPage() {
  const { user: currentUser } = useAuth()
  const isAdmin = currentUser?.role_id === 1
  
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Modal state for creating new users (admin only)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [createFormData, setCreateFormData] = useState({
    first_name: '',
    last_name: '',
    password: '',
    role_id: 2,
  })
  
  // Modal state for changing password (normal user for self)
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [passwordFormData, setPasswordFormData] = useState({
    new_password: '',
    confirm_password: '',
  })
  
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadUsers()
  }, [currentUser])

  const loadUsers = async () => {
    if (!currentUser) return
    
    try {
      if (isAdmin) {
        // Admin sees all users
        const data = await usersService.list()
        setUsers(data)
      } else {
        // Normal user sees only themselves
        const userData = await usersService.getById(currentUser.id)
        setUsers([userData])
      }
    } catch (err) {
      setError('Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  // === Admin: Create User ===
  const openCreateModal = () => {
    setCreateFormData({ first_name: '', last_name: '', password: '', role_id: 2 })
    setError('')
    setShowCreateModal(true)
  }

  const closeCreateModal = () => {
    setShowCreateModal(false)
    setCreateFormData({ first_name: '', last_name: '', password: '', role_id: 2 })
    setError('')
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    
    // Validation
    if (!createFormData.first_name.trim()) {
      setError('First name is required.')
      return
    }
    if (!createFormData.last_name.trim()) {
      setError('Last name is required.')
      return
    }
    if (!createFormData.password) {
      setError('Password is required.')
      return
    }
    if (createFormData.password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    
    setSaving(true)

    try {
      await usersService.create({
        first_name: createFormData.first_name.trim(),
        last_name: createFormData.last_name.trim(),
        password: createFormData.password,
        role_id: createFormData.role_id,
      })
      setSuccess('User created successfully!')
      closeCreateModal()
      loadUsers()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to create user. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // === Normal User: Change Password ===
  const openPasswordModal = () => {
    setPasswordFormData({ new_password: '', confirm_password: '' })
    setError('')
    setShowPasswordModal(true)
  }

  const closePasswordModal = () => {
    setShowPasswordModal(false)
    setPasswordFormData({ new_password: '', confirm_password: '' })
    setError('')
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    
    if (!passwordFormData.new_password) {
      setError('New password is required.')
      return
    }
    if (passwordFormData.new_password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (passwordFormData.new_password !== passwordFormData.confirm_password) {
      setError('Passwords do not match.')
      return
    }
    
    setSaving(true)

    try {
      await usersService.changePassword(currentUser!.id, passwordFormData.new_password)
      setSuccess('Password changed successfully!')
      closePasswordModal()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to change password. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // === Admin: Delete User ===
  const handleDelete = async (user: User) => {
    if (user.id === currentUser?.id) {
      setError('You cannot delete your own account.')
      return
    }
    
    if (!confirm(`Are you sure you want to delete user "${user.first_name} ${user.last_name}"? This action cannot be undone.`)) return

    setError('')
    setSuccess('')

    try {
      await usersService.delete(user.id)
      setSuccess('User deleted successfully!')
      setUsers(users.filter(u => u.id !== user.id))
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to delete user')
    }
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  const getRoleName = (roleId: number) => {
    return roleId === 1 ? 'Administrator' : 'User'
  }

  const getRoleBadgeClass = (roleId: number) => {
    return roleId === 1
      ? 'bg-purple-100 text-purple-700'
      : 'bg-gray-100 text-gray-600'
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            {isAdmin ? 'User Management' : 'My Account'}
          </h1>
          <p className="text-gray-500 mt-1">
            {isAdmin 
              ? 'Create and manage user accounts' 
              : 'View your account details and change your password'}
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 transition-colors"
          >
            <i className="fas fa-user-plus"></i>
            Add User
          </button>
        )}
      </div>

      {/* Alerts */}
      {error && !showCreateModal && !showPasswordModal && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
          <i className="fas fa-exclamation-circle text-red-500"></i>
          <p className="text-red-700">{error}</p>
          <button onClick={() => setError('')} className="ml-auto text-red-400 hover:text-red-600">
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {success && (
        <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg flex items-center gap-3">
          <i className="fas fa-check-circle text-green-500"></i>
          <p className="text-green-700">{success}</p>
          <button onClick={() => setSuccess('')} className="ml-auto text-green-400 hover:text-green-600">
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {/* Users Table / User Card */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-500 rounded-full animate-spin"></div>
          </div>
        ) : isAdmin ? (
          // Admin view: Table of all users
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  User
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Role
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Created
                </th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map((user) => (
                <tr key={user.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center">
                        <span className="font-semibold text-primary-600">
                          {user.first_name[0]}{user.last_name[0]}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium text-gray-800">
                          {user.first_name} {user.last_name}
                          {user.id === currentUser?.id && (
                            <span className="ml-2 text-xs text-primary-500">(You)</span>
                          )}
                        </p>
                        <p className="text-sm text-gray-500">ID: {user.id.slice(0, 8)}...</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${getRoleBadgeClass(user.role_id)}`}>
                      {getRoleName(user.role_id)}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500">
                    {formatDate(user.created_at)}
                  </td>
                  <td className="px-6 py-4 text-right">
                    {user.id !== currentUser?.id ? (
                      <button
                        onClick={() => handleDelete(user)}
                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete user"
                      >
                        <i className="fas fa-trash"></i>
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          // Normal user view: Profile card
          <div className="p-6">
            {users[0] && (
              <div className="flex items-start gap-6">
                <div className="w-20 h-20 rounded-full bg-primary-100 flex items-center justify-center">
                  <span className="font-bold text-2xl text-primary-600">
                    {users[0].first_name[0]}{users[0].last_name[0]}
                  </span>
                </div>
                <div className="flex-1">
                  <h2 className="text-xl font-semibold text-gray-800">
                    {users[0].first_name} {users[0].last_name}
                  </h2>
                  <p className="text-gray-500 mt-1">
                    <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${getRoleBadgeClass(users[0].role_id)}`}>
                      {getRoleName(users[0].role_id)}
                    </span>
                  </p>
                  <p className="text-sm text-gray-500 mt-3">
                    <i className="fas fa-calendar mr-2"></i>
                    Member since {formatDate(users[0].created_at)}
                  </p>
                  <div className="mt-6">
                    <button
                      onClick={openPasswordModal}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 transition-colors"
                    >
                      <i className="fas fa-key"></i>
                      Change Password
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Admin info notice */}
      {isAdmin && (
        <div className="mt-6 p-4 rounded-lg border border-blue-200 bg-blue-50">
          <div className="flex items-start space-x-3">
            <i className="fas fa-info-circle text-blue-500 mt-0.5"></i>
            <div>
              <p className="text-sm text-blue-800">
                <strong>Note:</strong> Once a user is created, their name and password cannot be changed by administrators. 
                Users can only change their own password. To reset a user's credentials, delete the account and create a new one.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal (Admin only) */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-800">Create New User</h2>
              <button
                onClick={closeCreateModal}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <i className="fas fa-times text-xl"></i>
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-5">
              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                  <i className="fas fa-exclamation-circle text-red-500"></i>
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}
              
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={createFormData.first_name}
                      onChange={(e) => setCreateFormData({ ...createFormData, first_name: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      placeholder="John"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Last Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={createFormData.last_name}
                      onChange={(e) => setCreateFormData({ ...createFormData, last_name: e.target.value })}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      placeholder="Doe"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={createFormData.password}
                    onChange={(e) => setCreateFormData({ ...createFormData, password: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    placeholder="At least 6 characters"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Role
                  </label>
                  <select
                    value={createFormData.role_id}
                    onChange={(e) => setCreateFormData({ ...createFormData, role_id: parseInt(e.target.value) })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  >
                    <option value={2}>User</option>
                    <option value={1}>Administrator</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={closeCreateModal}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 transition-colors disabled:opacity-50"
                >
                  {saving ? (
                    <span className="flex items-center gap-2">
                      <i className="fas fa-spinner fa-spin"></i>
                      Creating...
                    </span>
                  ) : (
                    'Create User'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Password Modal (Normal user) */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-800">Change Password</h2>
              <button
                onClick={closePasswordModal}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <i className="fas fa-times text-xl"></i>
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="p-5">
              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                  <i className="fas fa-exclamation-circle text-red-500"></i>
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    New Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={passwordFormData.new_password}
                    onChange={(e) => setPasswordFormData({ ...passwordFormData, new_password: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    placeholder="At least 6 characters"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Confirm Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={passwordFormData.confirm_password}
                    onChange={(e) => setPasswordFormData({ ...passwordFormData, confirm_password: e.target.value })}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    placeholder="Repeat your new password"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={closePasswordModal}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 transition-colors disabled:opacity-50"
                >
                  {saving ? (
                    <span className="flex items-center gap-2">
                      <i className="fas fa-spinner fa-spin"></i>
                      Saving...
                    </span>
                  ) : (
                    'Change Password'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
