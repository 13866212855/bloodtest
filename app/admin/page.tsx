import type { Metadata } from 'next';
import { AdminPortal } from '@/components/AdminPortal';

export const metadata: Metadata = {
  title: '系统管理后台 · 清糖笔记',
  description: '清糖笔记系统管理后台，用于查看和处理前台血糖记录与配置大模型参数。',
};

export default function AdminPage() {
  return <AdminPortal />;
}
