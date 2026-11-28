import React, { useState } from 'react';
import {
  Plus,
  PanelLeftClose,
  PanelLeft,
  Search,
  Trash2,
  Circle,
  MessageSquare,
  Activity,
  Layers,
  Sparkles,
} from 'lucide-react';
import OrbitLogo from '../shared/OrbitLogo';

export default function ChatSidebar({
  conversations = [],
  activeConversationId,
  activeId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  isCollapsed,
  collapsed: collapsedProp,
  onToggleCollapse,
  onToggle,
  backendConnected = true,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const collapsed = isCollapsed ?? collapsedProp ?? false;
  const currentActiveId = activeConversationId ?? activeId;
  const toggleSidebar = onToggleCollapse || onToggle;

  const filteredConversations = conversations.filter((c) =>
    (c.title || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <aside
      className={`h-full border-r border-[var(--border-subtle)] bg-[var(--surface-container-low)] flex-col transition-[width] duration-200 ease-out shrink-0 select-none z-40 ${
        collapsed ? 'hidden md:flex w-14' : 'fixed inset-y-12 left-0 w-64 flex md:relative md:inset-auto'
      }`}
    >
      {/* 1. Sidebar Header */}
      <div className="h-11 border-b border-[var(--border-subtle)] flex items-center justify-between px-3">
        {!collapsed ? (
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Projects
          </span>
        ) : (
          <div className="w-full flex justify-center">
            <OrbitLogo size={18} className="w-4 h-4" />
          </div>
        )}

        <button
          type="button"
          onClick={toggleSidebar}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`p-1 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer ${
            collapsed ? 'hidden' : 'block'
          }`}
        >
          <PanelLeftClose className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 2. New Project Button (Restrained hairline button) */}
      <div className="p-2.5">
        <button
          type="button"
          onClick={onNewConversation}
          className={`btn-orbital-secondary w-full flex items-center gap-2 text-xs font-medium cursor-pointer ${
            collapsed ? 'justify-center p-2' : 'px-3 py-1.5'
          }`}
          title="Start New Project"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>New Project</span>}
        </button>
      </div>

      {/* 3. Search Filter Input */}
      {!collapsed && (
        <div className="px-3 pb-2">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-3 text-[var(--text-tertiary)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className="w-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] rounded-full pl-8 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--border-focus)] transition-colors font-mono"
            />
          </div>
        </div>
      )}

      {/* 4. Real Architecture Conversations List */}
      <div className="flex-1 overflow-y-auto px-2 py-1 space-y-1 scrollbar-thin scrollbar-thumb-[var(--border-muted)]">
        {!collapsed && (
          <div className="px-2 pt-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] flex items-center justify-between">
            <span>Conversations</span>
            <span className="font-semibold">{conversations.length}</span>
          </div>
        )}

        {filteredConversations.length === 0 ? (
          !collapsed && (
            <div className="px-3 py-8 text-center text-xs text-[var(--text-tertiary)] font-mono space-y-1">
              <MessageSquare className="w-4 h-4 mx-auto text-[var(--text-tertiary)] opacity-40" />
              <p>{searchQuery ? 'No matching conversations' : 'No architectures yet'}</p>
            </div>
          )
        ) : (
          filteredConversations.map((conv) => {
            const isActive = conv.id === currentActiveId;
            return (
              <div
                key={conv.id}
                onClick={() => onSelectConversation(conv.id)}
                className={`group relative flex items-center gap-2.5 rounded-xl text-xs cursor-pointer transition-all ${
                  collapsed ? 'justify-center p-2.5' : 'px-2.5 py-2'
                } ${
                  isActive
                    ? 'bg-[var(--surface-container-mid)] text-[var(--text-primary)] font-semibold border border-[var(--border-muted)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)]/40'
                }`}
                title={conv.title}
              >
                <div className="shrink-0 flex items-center justify-center">
                  <Circle
                    className={`w-2 h-2 ${
                      isActive ? 'fill-[var(--accent-primary)] text-[var(--accent-primary)]' : 'text-[var(--text-tertiary)]'
                    }`}
                  />
                </div>

                {!collapsed && (
                  <>
                    <span className="truncate flex-1 text-left font-sans text-xs">
                      {conv.title || 'Untitled Architecture'}
                    </span>
                    {onDeleteConversation && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id, e);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-[var(--text-tertiary)] hover:text-[var(--status-warning)] transition-opacity"
                        title="Delete architecture conversation"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Sidebar Footer */}
      {collapsed && (
        <div className="p-3 border-t border-[var(--border-subtle)] flex items-center justify-center">
          <button
            type="button"
            onClick={toggleSidebar}
            title="Expand sidebar"
            className="p-1.5 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] cursor-pointer transition-colors"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </aside>
  );
}
