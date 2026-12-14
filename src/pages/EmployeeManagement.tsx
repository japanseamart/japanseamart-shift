import { useState, useEffect, useRef } from 'react';
import Papa from 'papaparse';
import { Role, Employee, Store, EmploymentType } from '../types';
import AdminLayout from '../components/AdminLayout';
import { getApiUrl } from '../config/api';

interface EmployeeManagementProps {
  role: Role;
  storeId: number | null;
  onLogout: () => void;
}

export default function EmployeeManagement({ role, storeId, onLogout }: EmployeeManagementProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [sortBy, setSortBy] = useState<'wage_asc' | 'wage_desc' | 'employment_type'>('wage_desc');
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    store_id: storeId || 1,
    employment_type: 'part_time' as EmploymentType,
    hourly_wage: 1000,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [resettingPinId, setResettingPinId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchEmployees();
    fetchStores();
  }, []);

  const fetchEmployees = async () => {
    try {
      const res = await fetch(getApiUrl('/api/employees'));
      const data = await res.json();
      setEmployees(data);
    } catch (error) {
      console.error('従業員取得エラー:', error);
    }
  };

  const fetchStores = async () => {
    try {
      const res = await fetch(getApiUrl('/api/stores'));
      const data = await res.json();
      setStores(data);
    } catch (error) {
      console.error('店舗取得エラー:', error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 店舗責任者は自店舗のみ
    if (role === 'store_manager' && formData.store_id !== storeId) {
      alert('自店舗の従業員のみ追加できます');
      return;
    }

    setSaving(true);
    try {
      const url = getApiUrl(
        editingEmployee
          ? `/api/employees/${editingEmployee.id}`
          : '/api/employees'
      );

      const method = editingEmployee ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...formData,
          hourly_wage: formData.employment_type === 'full_time' ? null : formData.hourly_wage,
        }),
      });

      if (res.ok) {
        await fetchEmployees();
        resetForm();
        setMessage({
          type: 'success',
          text: editingEmployee ? '従業員情報を更新しました' : '従業員を追加しました',
        });
      } else {
        const err = await res.json().catch(() => ({}));
        setMessage({ type: 'error', text: err.error || `保存に失敗しました（HTTP ${res.status}）` });
      }
    } catch (error) {
      console.error('従業員保存エラー:', error);
      setMessage({ type: 'error', text: '通信エラーで保存できませんでした' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (employee: Employee) => {
    // 店舗責任者は自店舗のみ
    if (role === 'store_manager' && employee.store_id !== storeId) {
      alert('自店舗の従業員のみ編集できます');
      return;
    }

    setEditingEmployee(employee);
    setFormData({
      name: employee.name,
      store_id: employee.store_id,
      employment_type: employee.employment_type,
      hourly_wage: employee.hourly_wage || 1000,
    });
    setIsCreating(true);
    setMessage(null);
    // フォームはページ上部にあるため、押しても画面が変わらず「無反応」に見えるのを防ぐ
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleResetPin = async (employee: Employee) => {
    if (role !== 'admin') {
      alert('暗証番号のリセットは本部のみ実行できます');
      return;
    }

    if (!confirm(
      `${employee.name} の暗証番号を初期値「0000」にリセットしますか？\n\n` +
      `リセット後、本人は「0000」でログインし、新しい暗証番号を設定し直す必要があります。`
    )) return;

    setResettingPinId(employee.id);
    try {
      const res = await fetch(getApiUrl(`/api/employees/${employee.id}/reset-pin`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ new_pin: '0000' }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMessage({ type: 'success', text: data.message || `${employee.name} の暗証番号をリセットしました` });
        fetchEmployees();
      } else {
        setMessage({ type: 'error', text: data.error || `リセットに失敗しました（HTTP ${res.status}）` });
      }
    } catch (error) {
      console.error('暗証番号リセットエラー:', error);
      setMessage({ type: 'error', text: '通信エラーでリセットできませんでした' });
    } finally {
      setResettingPinId(null);
    }
  };

  const handleDelete = async (employee: Employee) => {
    // 店舗責任者は自店舗のみ
    if (role === 'store_manager' && employee.store_id !== storeId) {
      alert('自店舗の従業員のみ削除できます');
      return;
    }

    if (!confirm(`${employee.name} を削除してもよろしいですか？`)) return;

    try {
      const res = await fetch(getApiUrl(`/api/employees/${employee.id}`), {
        method: 'DELETE',
        credentials: 'include',
      });

      if (res.ok) {
        fetchEmployees();
      }
    } catch (error) {
      console.error('従業員削除エラー:', error);
    }
  };

  const resetForm = () => {
    setIsCreating(false);
    setEditingEmployee(null);
    setFormData({
      name: '',
      store_id: storeId || 1,
      employment_type: 'part_time',
      hourly_wage: 1000,
    });
  };

  // CSVエクスポート
  const handleExportCSV = () => {
    const csvData = filteredEmployees.map(emp => {
      const store = stores.find(s => s.id === emp.store_id);
      const employmentTypeLabel = {
        part_time: 'パート・アルバイト',
        part_time_insured: 'パート社員',
        full_time: '正社員',
      }[emp.employment_type];

      return {
        従業員ID: emp.id,
        氏名: emp.name,
        所属店舗: store?.name || '',
        給与タイプ: employmentTypeLabel,
        時給: emp.hourly_wage || '-',
        登録日: emp.created_at,
      };
    });

    const csv = Papa.unparse(csvData, { header: true });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `従業員一覧_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  // CSVインポート
  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      complete: async (results) => {
        const data = results.data as any[];
        
        for (const row of data) {
          if (!row.氏名 || !row.所属店舗) continue;

          const store = stores.find(s => s.name === row.所属店舗);
          if (!store) continue;

          const employmentTypeMap: { [key: string]: string } = {
            'パート・アルバイト': 'part_time',
            'パート社員': 'part_time_insured',
            '正社員': 'full_time',
          };
          const employmentType = employmentTypeMap[row.給与タイプ as string] || 'part_time';

          const employeeData = {
            name: row.氏名,
            store_id: store.id,
            employment_type: employmentType,
            hourly_wage: employmentType === 'full_time' ? null : Number(row.時給) || 1000,
          };

          try {
            // IDがある場合は更新、ない場合は新規作成
            if (row.従業員ID) {
              await fetch(getApiUrl(`/api/employees/${row.従業員ID}`), {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(employeeData),
              });
            } else {
              await fetch(getApiUrl('/api/employees'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(employeeData),
              });
            }
          } catch (error) {
            console.error('従業員インポートエラー:', error);
          }
        }

        fetchEmployees();
        alert('CSVのインポートが完了しました');
      },
    });

    // ファイル選択をリセット
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // ソート（店舗管理者は既にバックエンドでフィルタ済み）
  const filteredEmployees = employees
    .sort((a, b) => {
      if (sortBy === 'wage_asc') {
        // 時給（低い順）- 正社員は最後
        const wageA = a.employment_type === 'full_time' ? 999999 : (a.hourly_wage || 0);
        const wageB = b.employment_type === 'full_time' ? 999999 : (b.hourly_wage || 0);
        return wageA - wageB;
      } else if (sortBy === 'wage_desc') {
        // 時給（高い順）- 正社員は最後
        const wageA = a.employment_type === 'full_time' ? -1 : (a.hourly_wage || 0);
        const wageB = b.employment_type === 'full_time' ? -1 : (b.hourly_wage || 0);
        return wageB - wageA;
      } else {
        // 給与タイプ順（パート・アルバイト → パート社員 → 正社員）
        const typeOrder = { part_time: 1, part_time_insured: 2, full_time: 3 };
        return typeOrder[a.employment_type] - typeOrder[b.employment_type];
      }
    });

  const employmentTypeLabel = (type: EmploymentType) => {
    switch (type) {
      case 'part_time': return 'パート・アルバイト';
      case 'part_time_insured': return 'パート社員';
      case 'full_time': return '正社員';
    }
  };

  return (
    <AdminLayout role={role} storeId={storeId} onLogout={onLogout}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold text-gray-800">従業員管理</h1>
          <div className="flex gap-2">
            <button onClick={handleExportCSV} className="btn-secondary">
              <svg className="w-4 h-4 inline mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              CSVエクスポート
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleImportCSV}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary"
            >
              <svg className="w-4 h-4 inline mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              CSVインポート
            </button>
            <button onClick={() => setIsCreating(true)} className="btn-primary">
              + 新規従業員追加
            </button>
          </div>
        </div>

        {/* 通知メッセージ */}
        {message && (
          <div className={`p-4 rounded-lg border-2 flex items-start justify-between gap-3 ${
            message.type === 'success'
              ? 'bg-green-50 border-green-300 text-green-800'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}>
            <p className="text-sm font-medium">
              {message.type === 'success' ? '✅ ' : '⚠️ '}{message.text}
            </p>
            <button
              onClick={() => setMessage(null)}
              className="text-xs px-2 py-1 rounded hover:bg-black/5"
            >
              ✕
            </button>
          </div>
        )}

        {/* 従業員フォーム */}
        {isCreating && (
          <div className="card" ref={formRef}>
            <h2 className="text-xl font-bold text-gray-800 mb-6">
              {editingEmployee ? `従業員編集 - ${editingEmployee.name}` : '新規従業員追加'}
            </h2>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    氏名 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    所属店舗 <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formData.store_id}
                    onChange={(e) => setFormData({ ...formData, store_id: Number(e.target.value) })}
                    className="input-field"
                    disabled={role === 'store_manager'}
                  >
                    {stores
                      .filter(store => role === 'admin' || store.id === storeId)
                      .map(store => (
                        <option key={store.id} value={store.id}>{store.name}</option>
                      ))
                    }
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    給与タイプ <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formData.employment_type}
                    onChange={(e) => setFormData({ ...formData, employment_type: e.target.value as EmploymentType })}
                    className="input-field"
                  >
                    <option value="part_time">パート・アルバイト</option>
                    <option value="part_time_insured">パート社員</option>
                    <option value="full_time">正社員</option>
                  </select>
                </div>

                {/* 時給入力は本部のみ */}
                {role === 'admin' && formData.employment_type !== 'full_time' && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      時給（円） <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={formData.hourly_wage}
                      onChange={(e) => setFormData({ ...formData, hourly_wage: Number(e.target.value) })}
                      className="input-field"
                      min="0"
                      required
                    />
                  </div>
                )}
              </div>

              <div className="flex gap-4">
                <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60 disabled:cursor-not-allowed">
                  {saving ? '保存中…' : editingEmployee ? '更新' : '追加'}
                </button>
                <button type="button" onClick={resetForm} className="btn-secondary">
                  キャンセル
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ソート（店舗管理者の場合はフィルター不要） */}
        <div className="card">
          <div className="flex flex-col md:flex-row gap-4">
            {role === 'admin' && (
              <div className="flex-1">
                <label className="block text-sm font-medium text-gray-700 mb-2">表示店舗</label>
                <div className="px-3 py-2 bg-gray-50 rounded-lg text-sm text-gray-700">
                  全店舗表示中
                </div>
              </div>
            )}
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-2">並び替え</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'wage_asc' | 'wage_desc' | 'employment_type')}
                className="input-field"
              >
                {/* 時給ソートは本部のみ */}
                {role === 'admin' && <option value="wage_asc">時給（低い順）</option>}
                {role === 'admin' && <option value="wage_desc">時給（高い順）</option>}
                <option value="employment_type">給与タイプ</option>
              </select>
            </div>
          </div>
        </div>

        {/* 従業員一覧 */}
        <div className="card">
          <h2 className="text-xl font-bold text-gray-800 mb-4">
            従業員一覧 ({filteredEmployees.length}名)
          </h2>
          
          {/* デスクトップ: テーブル表示 */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">氏名</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">所属店舗</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">給与タイプ</th>
                  {/* 時給は本部のみ表示 */}
                  {role === 'admin' && <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">時給</th>}
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">操作</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredEmployees.map((employee) => {
                  const store = stores.find(s => s.id === employee.store_id);
                  return (
                    <tr key={employee.id}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {employee.id}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                        {employee.name}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {store?.name}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {employmentTypeLabel(employee.employment_type)}
                      </td>
                      {/* 時給は本部のみ表示 */}
                      {role === 'admin' && (
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {employee.hourly_wage ? `¥${employee.hourly_wage.toLocaleString()}` : '-'}
                        </td>
                      )}
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2">
                        <button
                          onClick={() => handleEdit(employee)}
                          className="text-ocean-600 hover:text-ocean-900 font-bold"
                        >
                          編集
                        </button>
                        {role === 'admin' && (
                          <button
                            onClick={() => handleResetPin(employee)}
                            disabled={resettingPinId === employee.id}
                            className={`font-bold ${
                              resettingPinId === employee.id
                                ? 'text-gray-400 cursor-not-allowed'
                                : employee.pin_is_default
                                  ? 'text-gray-400'
                                  : 'text-amber-600 hover:text-amber-800'
                            }`}
                            title={employee.pin_is_default ? '初期暗証番号(0000)のままです' : '暗証番号を初期値にリセット'}
                          >
                            {resettingPinId === employee.id ? '処理中…' : '🔑 PINリセット'}
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(employee)}
                          className="text-red-600 hover:text-red-900"
                        >
                          削除
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* モバイル: カード表示 */}
          <div className="md:hidden space-y-3">
            {filteredEmployees.map((employee) => {
              const store = stores.find(s => s.id === employee.store_id);
              return (
                <div
                  key={employee.id}
                  className="border-2 border-gray-200 rounded-lg p-4 bg-white hover:border-ocean-400 transition-colors"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-lg">👤</span>
                        <h3 className="font-bold text-base text-gray-900">{employee.name}</h3>
                        <span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded">
                          ID:{employee.id}
                        </span>
                      </div>
                      <div className="text-sm text-gray-600 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-ocean-600">🏪</span>
                          <span>{store?.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-ocean-600">💼</span>
                          <span>{employmentTypeLabel(employee.employment_type)}</span>
                        </div>
                        {/* 時給は本部のみ表示 */}
                        {role === 'admin' && employee.hourly_wage && (
                          <div className="flex items-center gap-2">
                            <span className="text-ocean-600">💰</span>
                            <span className="font-bold text-ocean-700">
                              ¥{employee.hourly_wage.toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 pt-3 border-t border-gray-200">
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleEdit(employee)}
                        className="flex-1 h-10 bg-ocean-50 text-ocean-700 rounded-lg hover:bg-ocean-100 transition-colors font-medium text-sm"
                      >
                        ✏️ 編集
                      </button>
                      <button
                        onClick={() => handleDelete(employee)}
                        className="flex-1 h-10 bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition-colors font-medium text-sm"
                      >
                        🗑️ 削除
                      </button>
                    </div>
                    {role === 'admin' && (
                      <button
                        onClick={() => handleResetPin(employee)}
                        disabled={resettingPinId === employee.id}
                        className={`w-full h-10 rounded-lg transition-colors font-medium text-sm ${
                          resettingPinId === employee.id
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : employee.pin_is_default
                              ? 'bg-gray-100 text-gray-400'
                              : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                        }`}
                      >
                        {resettingPinId === employee.id
                          ? '処理中…'
                          : employee.pin_is_default
                            ? '🔑 暗証番号は初期値(0000)です'
                            : '🔑 暗証番号をリセット'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
