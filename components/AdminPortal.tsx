'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Eye,
  EyeOff,
  ImageIcon,
  Lock,
  LogOut,
  MessageSquareText,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_USER_SETTINGS,
  evaluateGlucoseStatus,
  formatDateTimeCN,
  getContextLabel,
  getExerciseLabel,
  getMealLabel,
  STATUS_META,
} from '@/lib/glucose-utils';
import { safeFetchJson } from '@/lib/safe-fetch';
import type { AdminHandleStatus, LlmConfig, ServerGlucoseRecord } from '@/lib/types';

type AdminTab = 'records' | 'llm';
type StatusFilter = 'all' | AdminHandleStatus;

const ADMIN_STATUS_LABELS: Record<
  AdminHandleStatus,
  { label: string; textClass: string }
> = {
  pending: { label: '待处理', textClass: 'text-slate-500' },
  reviewed: { label: '已复核', textClass: 'text-emerald-700' },
  flagged: { label: '需关注', textClass: 'text-amber-700' },
};

export function AdminPortal() {
  const [token, setToken] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('records');

  // Records state
  const [records, setRecords] = useState<ServerGlucoseRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Record handling state
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [handleStatus, setHandleStatus] = useState<AdminHandleStatus>('reviewed');
  const [handleNote, setHandleNote] = useState('');
  const [savingHandle, setSavingHandle] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // LLM config state
  const [llmBaseUrl, setLlmBaseUrl] = useState('');
  const [llmApiKey, setLlmApiKey] = useState('');
  const [llmTextModel, setLlmTextModel] = useState('');
  const [llmImageModel, setLlmImageModel] = useState('');
  const [llmUpdatedAtMs, setLlmUpdatedAtMs] = useState<number | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [loadingLlm, setLoadingLlm] = useState(false);
  const [savingLlm, setSavingLlm] = useState(false);
  const [llmFeedback, setLlmFeedback] = useState<string | null>(null);
  const [llmError, setLlmError] = useState<string | null>(null);

  // LLM test state
  const [testingText, setTestingText] = useState(false);
  const [textTestResult, setTextTestResult] = useState<{
    ok: boolean;
    latencyMs?: number;
    model?: string;
    replyText?: string;
    error?: string;
  } | null>(null);

  const [testingImage, setTestingImage] = useState(false);
  const [imageTestResult, setImageTestResult] = useState<{
    ok: boolean;
    latencyMs?: number;
    model?: string;
    imageUrl?: string;
    error?: string;
  } | null>(null);

  const handleUnauthorized = useCallback(() => {
    setToken(null);
    setLoginError('管理会话已失效，请重新登录');
  }, []);

  const fetchRecords = useCallback(
    async (authToken: string) => {
      setLoadingRecords(true);
      setRecordsError(null);
      try {
        const res = await fetch('/api/admin/records', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await res.json()) as {
          records?: ServerGlucoseRecord[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || '加载记录失败');
        }
        setRecords(Array.isArray(data.records) ? data.records : []);
      } catch (err) {
        setRecordsError(err instanceof Error ? err.message : '加载记录失败');
      } finally {
        setLoadingRecords(false);
      }
    },
    [handleUnauthorized]
  );

  const fetchLlmConfig = useCallback(
    async (authToken: string) => {
      setLoadingLlm(true);
      setLlmError(null);
      try {
        const res = await fetch('/api/admin/llm-config', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await res.json()) as { config?: LlmConfig; error?: string };
        if (!res.ok || !data.config) {
          throw new Error(data.error || '获取模型参数失败');
        }
        setLlmBaseUrl(data.config.baseUrl);
        setLlmApiKey(data.config.apiKey);
        setLlmTextModel(data.config.textModel);
        setLlmImageModel(data.config.imageModel);
        setLlmUpdatedAtMs(data.config.updatedAtMs);
      } catch (err) {
        setLlmError(err instanceof Error ? err.message : '获取模型参数失败');
      } finally {
        setLoadingLlm(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      void fetchRecords(token);
      void fetchLlmConfig(token);
    });
    return () => {
      cancelled = true;
    };
  }, [token, fetchRecords, fetchLlmConfig]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || '登录失败');
      }
      setToken(data.token);
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUsername('');
    setPassword('');
    setRecords([]);
    setLlmApiKey('');
  };

  const openHandleEditor = (rec: ServerGlucoseRecord) => {
    if (editingRecordId === rec.id) {
      setEditingRecordId(null);
      return;
    }
    setEditingRecordId(rec.id);
    setHandleStatus(rec.adminStatus === 'pending' ? 'reviewed' : rec.adminStatus);
    setHandleNote(rec.adminNote || '');
  };

  const handleSaveRecordReview = async (id: string) => {
    if (!token) return;
    setSavingHandle(true);
    setRecordsError(null);
    try {
      const res = await fetch(`/api/admin/records/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          adminStatus: handleStatus,
          adminNote: handleNote,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        record?: ServerGlucoseRecord;
        error?: string;
      };
      if (!res.ok || !data.record) {
        throw new Error(data.error || '保存处理状态失败');
      }
      setRecords((prev) => prev.map((r) => (r.id === id ? data.record! : r)));
      setEditingRecordId(null);
    } catch (err) {
      setRecordsError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingHandle(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!token) return;
    setRecordsError(null);
    try {
      const res = await fetch(`/api/admin/records/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || '删除失败');
      }
      setRecords((prev) => prev.filter((r) => r.id !== id));
      setConfirmDeleteId(null);
      if (editingRecordId === id) {
        setEditingRecordId(null);
      }
    } catch (err) {
      setRecordsError(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleSaveLlmConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingLlm(true);
    setLlmFeedback(null);
    setLlmError(null);
    try {
      const res = await fetch('/api/admin/llm-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          baseUrl: llmBaseUrl,
          apiKey: llmApiKey,
          textModel: llmTextModel,
          imageModel: llmImageModel,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { config?: LlmConfig; error?: string };
      if (!res.ok || !data.config) {
        throw new Error(data.error || '保存参数失败');
      }
      setLlmBaseUrl(data.config.baseUrl);
      setLlmApiKey(data.config.apiKey);
      setLlmTextModel(data.config.textModel);
      setLlmImageModel(data.config.imageModel);
      setLlmUpdatedAtMs(data.config.updatedAtMs);
      setLlmFeedback('大模型默认参数已保存生效');
    } catch (err) {
      setLlmError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingLlm(false);
    }
  };

  const handleTestModel = async (mode: 'text' | 'image') => {
    if (!token) return;
    if (mode === 'text') {
      setTestingText(true);
      setTextTestResult(null);
    } else {
      setTestingImage(true);
      setImageTestResult(null);
    }

    try {
      const res = await safeFetchJson<{
        ok: boolean;
        latencyMs?: number;
        model?: string;
        replyText?: string;
        imageUrl?: string;
        error?: string;
      }>('/api/admin/llm-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode,
          config: {
            baseUrl: llmBaseUrl,
            apiKey: llmApiKey,
            textModel: llmTextModel,
            imageModel: llmImageModel,
          },
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.errorText) {
        throw new Error(res.errorText);
      }
      const data = res.data ?? { ok: false, error: '未收到有效响应' };
      if (mode === 'text') {
        setTextTestResult(data);
      } else {
        setImageTestResult(data);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '请求失败';
      if (mode === 'text') {
        setTextTestResult({ ok: false, error: message });
      } else {
        setImageTestResult({ ok: false, error: message });
      }
    } finally {
      if (mode === 'text') {
        setTestingText(false);
      } else {
        setTestingImage(false);
      }
    }
  };

  const stats = useMemo(() => {
    const total = records.length;
    let pending = 0;
    let reviewed = 0;
    let flagged = 0;
    for (const r of records) {
      if (r.adminStatus === 'reviewed') reviewed += 1;
      else if (r.adminStatus === 'flagged') flagged += 1;
      else pending += 1;
    }
    return { total, pending, reviewed, flagged };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'all' && r.adminStatus !== statusFilter) return false;
      if (q) {
        const sub = r.submitterName.toLowerCase();
        const note = r.note.toLowerCase();
        const adm = r.adminNote.toLowerCase();
        const ctx = getContextLabel(r.context).toLowerCase();
        const val = r.valueMmol.toFixed(1);
        if (
          !sub.includes(q) &&
          !note.includes(q) &&
          !adm.includes(q) &&
          !ctx.includes(q) &&
          !val.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [records, searchTerm, statusFilter]);

  const defaultRangeSettings = useMemo(
    () => ({
      uid: 'admin_view',
      displayName: '',
      ...DEFAULT_USER_SETTINGS,
    }),
    []
  );

  if (!token) {
    return (
      <div className="min-h-screen bg-[#f7f9fb] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">清糖笔记 · 系统管理后台</h1>
            <p className="text-xs text-slate-500">
              请使用管理员凭证登录以管理大模型配置与审核前台记录
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="adminUser" className="block text-xs font-medium text-slate-700">
                管理员账号
              </label>
              <input
                id="adminUser"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="请输入管理员账号"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="adminPass" className="block text-xs font-medium text-slate-700">
                登录密码
              </label>
              <div className="relative">
                <input
                  id="adminPass"
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入登录密码"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  aria-label="切换密码显示"
                >
                  {showLoginPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              {loggingIn ? '验证中...' : '登录管理后台'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f9fb]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <ShieldCheck className="w-4 h-4 text-teal-700" />
            <span className="text-base font-bold tracking-tight text-slate-900">
              清糖笔记 · 管理后台
            </span>
          </div>

          <nav className="flex items-center gap-7 text-sm font-medium" aria-label="后台导航">
            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'records'
                  ? 'border-teal-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              前台记录处理
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('llm')}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'llm'
                  ? 'border-teal-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              大模型参数配置
            </button>
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            退出登录
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            {activeTab === 'records' ? (
              <>
                {/* 4-Column Admin Records KPI Strip */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                    <div className="text-xs text-slate-500">前台总记录数</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {stats.total}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                    <div className="text-xs text-slate-500">待处理</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-700">
                      {stats.pending}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                    <div className="text-xs text-slate-500">已复核</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                      {stats.reviewed}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                    <div className="text-xs text-slate-500">需重点关注</div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                      {stats.flagged}
                    </div>
                  </div>
                </section>

                {/* Records Table Card */}
                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        前台提交血糖记录列表
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        查看用户提交的所有血糖监测记录，可进行健康复核标注、填写指导意见或清理异常记录。
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={loadingRecords}
                      onClick={() => token && fetchRecords(token)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap self-start md:self-auto"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingRecords ? 'animate-spin' : ''}`}
                      />
                      刷新记录
                    </button>
                  </div>

                  {/* Filters */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8 relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="搜索提交人、测量时段、血糖数值、用户备注或后台意见..."
                        className="w-full pl-9 pr-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                        aria-label="按后台处理状态筛选"
                        className="w-full px-3 py-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
                      >
                        <option value="all">全部处理状态</option>
                        <option value="pending">仅看：待处理</option>
                        <option value="reviewed">仅看：已复核</option>
                        <option value="flagged">仅看：需关注</option>
                      </select>
                    </div>
                  </div>

                  {recordsError && (
                    <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      {recordsError}
                    </div>
                  )}

                  {filteredRecords.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg bg-slate-50/40">
                      {loadingRecords ? '正在加载前台记录...' : '暂无符合条件的前台血糖记录'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                            <th className="py-2.5 pr-3">提交人</th>
                            <th className="py-2.5 px-3">测量时间</th>
                            <th className="py-2.5 px-3">时段</th>
                            <th className="py-2.5 px-3 text-right">血糖值</th>
                            <th className="py-2.5 px-3">参考评估</th>
                            <th className="py-2.5 px-3">饮食 · 运动 · 备注</th>
                            <th className="py-2.5 px-3">处理状态</th>
                            <th className="py-2.5 pl-3 text-right">操作</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {filteredRecords.map((rec) => {
                            const glStatus = evaluateGlucoseStatus(
                              rec.valueMmol,
                              rec.context,
                              defaultRangeSettings
                            );
                            const glMeta = STATUS_META[glStatus];
                            const admMeta = ADMIN_STATUS_LABELS[rec.adminStatus] ?? ADMIN_STATUS_LABELS.pending;
                            const isEditing = editingRecordId === rec.id;
                            const isDeleting = confirmDeleteId === rec.id;

                            return (
                              <React.Fragment key={rec.id}>
                                <tr className="hover:bg-slate-50/70 transition-colors">
                                  <td className="py-3 pr-3 font-medium text-slate-900 whitespace-nowrap">
                                    {rec.submitterName || '控糖用户'}
                                  </td>
                                  <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                    {formatDateTimeCN(rec.measuredAtMs)}
                                  </td>
                                  <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                                    {getContextLabel(rec.context)}
                                  </td>
                                  <td className="py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums">
                                    <span className="font-semibold text-slate-900">
                                      {rec.valueMmol.toFixed(1)}
                                    </span>
                                    <span className="text-slate-400 ml-1">mmol/L</span>
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span className={`font-semibold ${glMeta.textClass}`}>
                                      {glMeta.label}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 max-w-xs">
                                    <div className="text-slate-500 truncate">
                                      饮食:{getMealLabel(rec.mealLevel)} · 运动:
                                      {getExerciseLabel(rec.exerciseLevel)} ·{' '}
                                      {rec.medicationTaken ? '已用药' : '未标注用药'}
                                      {rec.note ? ` — ${rec.note}` : ''}
                                    </div>
                                    {rec.adminNote && (
                                      <div className="text-[11px] text-teal-700 mt-0.5 truncate">
                                        处理意见：{rec.adminNote}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span className={`font-semibold ${admMeta.textClass}`}>
                                      {admMeta.label}
                                    </span>
                                  </td>
                                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                                    {isDeleting ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteRecord(rec.id)}
                                          className="px-2 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded"
                                        >
                                          确认删除
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(null)}
                                          className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800"
                                        >
                                          取消
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => openHandleEditor(rec)}
                                          className="px-2.5 py-1 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors"
                                        >
                                          {isEditing ? '收起' : '处理'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(rec.id)}
                                          className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                                          aria-label="删除记录"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>

                                {isEditing && (
                                  <tr className="bg-slate-50/90">
                                    <td colSpan={8} className="p-4">
                                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                                        <div className="md:col-span-3 space-y-1">
                                          <label className="block text-xs font-medium text-slate-700">
                                            处理结论
                                          </label>
                                          <select
                                            value={handleStatus}
                                            onChange={(e) =>
                                              setHandleStatus(e.target.value as AdminHandleStatus)
                                            }
                                            className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                                          >
                                            <option value="pending">待处理</option>
                                            <option value="reviewed">已复核（正常归档）</option>
                                            <option value="flagged">需关注（异常提示）</option>
                                          </select>
                                        </div>

                                        <div className="md:col-span-7 space-y-1">
                                          <label className="block text-xs font-medium text-slate-700">
                                            处理意见 / 控糖建议（用户可在记录明细看到）
                                          </label>
                                          <input
                                            type="text"
                                            maxLength={300}
                                            value={handleNote}
                                            onChange={(e) => setHandleNote(e.target.value)}
                                            placeholder="例如：餐后血糖偏高，建议减少精制主食并餐后散步20分钟"
                                            className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                                          />
                                        </div>

                                        <div className="md:col-span-2 flex items-center justify-end gap-2">
                                          <button
                                            type="button"
                                            disabled={savingHandle}
                                            onClick={() => handleSaveRecordReview(rec.id)}
                                            className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
                                          >
                                            <Check className="w-3.5 h-3.5" />
                                            {savingHandle ? '保存中...' : '保存处理'}
                                          </button>
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            ) : (
              /* Tab 2: LLM Configuration & Live Testing */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleSaveLlmConfig}
                  className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        默认大模型接口与模型配置
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        保存后将立即用于前台「三餐建议」文本配餐及菜品参考图生成。
                      </p>
                    </div>
                    {llmUpdatedAtMs && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        更新于 {formatDateTimeCN(llmUpdatedAtMs)}
                      </span>
                    )}
                  </div>

                  {loadingLlm ? (
                    <div className="py-12 text-center text-xs text-slate-500">
                      正在加载当前大模型配置...
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="llmBaseUrl"
                          className="block text-xs font-medium text-slate-700"
                        >
                          API Base URL
                        </label>
                        <input
                          id="llmBaseUrl"
                          type="url"
                          required
                          value={llmBaseUrl}
                          onChange={(e) => setLlmBaseUrl(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="llmApiKey"
                          className="block text-xs font-medium text-slate-700"
                        >
                          API Key
                        </label>
                        <div className="relative">
                          <input
                            id="llmApiKey"
                            type={showApiKey ? 'text' : 'password'}
                            required
                            value={llmApiKey}
                            onChange={(e) => setLlmApiKey(e.target.value)}
                            className="w-full pl-3.5 pr-10 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKey((prev) => !prev)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                            aria-label="显示或隐藏 API Key"
                          >
                            {showApiKey ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="llmTextModel"
                            className="block text-xs font-medium text-slate-700"
                          >
                            文本模型（Text Model）
                          </label>
                          <input
                            id="llmTextModel"
                            type="text"
                            required
                            value={llmTextModel}
                            onChange={(e) => setLlmTextModel(e.target.value)}
                            className="w-full px-3.5 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="llmImageModel"
                            className="block text-xs font-medium text-slate-700"
                          >
                            图片模型（Image Model）
                          </label>
                          <input
                            id="llmImageModel"
                            type="text"
                            required
                            value={llmImageModel}
                            onChange={(e) => setLlmImageModel(e.target.value)}
                            className="w-full px-3.5 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {llmError && (
                    <div className="px-3.5 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      {llmError}
                    </div>
                  )}
                  {llmFeedback && (
                    <div className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                      {llmFeedback}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={testingText || loadingLlm}
                        onClick={() => handleTestModel('text')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors"
                      >
                        <MessageSquareText className="w-3.5 h-3.5 text-teal-700" />
                        {testingText ? '测试文本模型中...' : '测试文本模型'}
                      </button>

                      <button
                        type="button"
                        disabled={testingImage || loadingLlm}
                        onClick={() => handleTestModel('image')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-teal-700" />
                        {testingImage ? '测试图片模型中...' : '测试图片模型'}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={savingLlm || loadingLlm}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingLlm ? '保存中...' : '保存参数'}
                    </button>
                  </div>
                </form>

                {/* Right: Live Test Output Panel */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">文本模型连通性测试结果</h3>
                      {textTestResult?.latencyMs !== undefined && (
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {textTestResult.latencyMs} ms
                        </span>
                      )}
                    </div>
                    {textTestResult ? (
                      textTestResult.ok ? (
                        <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-1.5 text-xs">
                          <div className="font-semibold text-emerald-800">
                            连接成功 · 模型 {textTestResult.model}
                          </div>
                          <p className="text-slate-700 leading-relaxed">
                            {textTestResult.replyText}
                          </p>
                        </div>
                      ) : (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                          测试失败：{textTestResult.error}
                        </div>
                      )
                    ) : (
                      <p className="text-xs text-slate-400">
                        点击左侧「测试文本模型」按钮，将使用当前表单参数向模型发送一次真实对话测试。
                      </p>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">图片模型连通性测试结果</h3>
                      {imageTestResult?.latencyMs !== undefined && (
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {imageTestResult.latencyMs} ms
                        </span>
                      )}
                    </div>
                    {imageTestResult ? (
                      imageTestResult.ok && imageTestResult.imageUrl ? (
                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold text-emerald-800">
                            生成成功 · 模型 {imageTestResult.model}
                          </div>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={imageTestResult.imageUrl}
                            alt="图片模型测试输出"
                            referrerPolicy="no-referrer"
                            className="w-full h-48 object-cover rounded-lg border border-slate-200"
                          />
                        </div>
                      ) : (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                          测试失败：{imageTestResult.error}
                        </div>
                      )
                    ) : (
                      <p className="text-xs text-slate-400">
                        点击左侧「测试图片模型」按钮，将生成一张示例控糖餐图片以验证生图端点。
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
