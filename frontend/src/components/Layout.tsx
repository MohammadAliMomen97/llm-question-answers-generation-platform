import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Layout() {
  const { user, logout } = useAuth()

  const getInitials = () => {
    if (!user) return '??'
    return `${user.first_name[0]}${user.last_name[0]}`.toUpperCase()
  }

  const getRoleName = () => {
    return user?.role_id === 1 ? 'Administrator' : 'User'
  }

  const navItems = [
    { to: '/generate', icon: 'fa-wand-magic-sparkles', label: 'Generate Questions' },
    { to: '/files', icon: 'fa-folder-open', label: 'My Files' },
    { to: '/prompts', icon: 'fa-file-lines', label: 'Prompt Templates' },
    { to: '/api-keys', icon: 'fa-key', label: 'API Keys' },
    { to: '/users', icon: user?.role_id === 1 ? 'fa-users-gear' : 'fa-user', label: user?.role_id === 1 ? 'User Management' : 'My Account' },
  ]

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-200 flex flex-col">
        {/* Logo */}
        <div className="p-5 border-b border-gray-200">
          <h1 className="font-bold text-xl leading-tight text-primary-500">
            Question Generator
          </h1>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4">
          <ul className="space-y-1">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    `sidebar-item ${isActive ? 'active' : ''}`
                  }
                >
                  <i className={`fas ${item.icon} w-5 text-center`}></i>
                  <span className="text-sm font-medium">{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* User Profile */}
        <div className="p-4 border-t border-gray-200">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-full flex items-center justify-center bg-primary-100">
              <span className="font-semibold text-sm text-primary-500">
                {getInitials()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">
                {user?.first_name} {user?.last_name}
              </p>
              <p className="text-xs text-gray-500">{getRoleName()}</p>
            </div>
            <button
              onClick={logout}
              className="text-gray-400 hover:text-gray-600 transition-colors"
              title="Logout"
            >
              <i className="fas fa-right-from-bracket"></i>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto bg-gray-50">
        <Outlet />
      </main>
    </div>
  )
}
