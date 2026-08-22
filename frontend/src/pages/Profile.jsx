import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../contexts/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import {
    UserCircle, Mail, GraduationCap, Building2, Sparkles, Calendar,
    FileCheck, ExternalLink, Upload, CheckCircle2, Clock, XCircle,
    Save, Shield, Eye, AlertCircle, Lock, Globe, Linkedin, Loader2, Info,
    FileText, RefreshCw
} from 'lucide-react';
import './Profile.css';

const DEFAULT_OFFICIAL_PROVIDERS = [
    {
        id: 1,
        name: 'Information Technology Institute (ITI)',
        name_ar: 'معهد تكنولوجيا المعلومات (ITI)',
        website_url: 'https://iti.gov.eg',
        linkedin_url: 'https://www.linkedin.com/school/information-technology-institute-iti/'
    },
    {
        id: 2,
        name: 'National Telecommunication Institute (NTI)',
        name_ar: 'المعهد القومي للاتصالات (NTI)',
        website_url: 'https://nti.sci.eg',
        linkedin_url: 'https://www.linkedin.com/school/national-telecommunication-institute/'
    },
    {
        id: 3,
        name: 'Digital Egypt Pioneers Initiative (DEPI)',
        name_ar: 'مبادرة رواد مصر الرقمية (DEPI)',
        website_url: 'https://depi.gov.eg',
        linkedin_url: 'https://www.linkedin.com/company/digital-egypt-pioneers-initiative-depi/'
    },
    {
        id: 4,
        name: 'Creativa Innovation Hubs',
        name_ar: 'مراكز إبداع مصر الرقمية (Creativa)',
        website_url: 'https://creativa.gov.eg',
        linkedin_url: 'https://www.linkedin.com/company/creativa-hubs/'
    }
];

const TRACK_PRESETS = [
    'Web Development',
    'Mobile App Development',
    'Artificial Intelligence & ML',
    'Data Science & Analytics',
    'Embedded Systems & IoT',
    'Cybersecurity',
    'Cloud & DevOps',
    'UI/UX Design',
    'Robotics & Automation',
    'Computer Networks'
];

function formatDateForInput(dateStr) {
    if (!dateStr) return '';
    const match = String(dateStr).match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : String(dateStr).split(' ')[0] || '';
}

export default function Profile() {
    const { lang } = useI18n();
    const { user, profile: authProfile, refreshProfile } = useAuth();
    const navigate = useNavigate();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    // Active tab: 'training' | 'profile'
    const [activeTab, setActiveTab] = useState(() => (user?.is_external === true || user?.is_external === 1 || user?.is_external === '1') ? 'training' : 'profile');

    // Helper for auth headers
    const authHeaders = (extra = {}) => {
        let uid = user?.id || user?.uuid || user?.student_id;
        if (!uid) {
            try {
                const storedStr = sessionStorage.getItem('erth_session_cache');
                if (storedStr) {
                    const stored = JSON.parse(storedStr);
                    uid = stored?.data?.user?.id || stored?.data?.user?.uuid;
                }
            } catch (_) {}
        }
        const token = localStorage.getItem('token') || localStorage.getItem('auth_token') || uid;
        return {
            ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
            ...(uid ? { 'X-User-Id': String(uid) } : {}),
            ...extra
        };
    };

    // Profile data state (strictly uneditable/read-only personal & academic info)
    const [profileData, setProfileData] = useState({
        full_name: '',
        student_id: '',
        email: '',
        major: '',
        department: '',
        academic_year: '',
        role: '',
        is_external: false,
        training_type: 'internal'
    });

    const isTrainee = (profileData.role || user?.role || 'trainee') === 'trainee';
    const isExternal = isTrainee && Boolean(
        profileData.is_external === true ||
        profileData.is_external === 1 ||
        profileData.is_external === '1'
    );

    useEffect(() => {
        if (!isExternal && activeTab === 'training') {
            setActiveTab('profile');
        }
    }, [isExternal, activeTab]);

    // External Training state (editable by student)
    const [trainingData, setTrainingData] = useState({
        course_id: '',
        training_start_date: '',
        final_track: '',
        provider_type: 'contracted', // 'contracted' | 'custom'
        provider_id: '1',
        custom_provider_name: '',
        custom_provider_website: '',
        custom_provider_linkedin: '',
        verification_doc_url: '',
        verification_status: 'pending',
        verification_feedback: ''
    });

    const [availableProviders, setAvailableProviders] = useState(DEFAULT_OFFICIAL_PROVIDERS);

    // File upload state
    const [verifFile, setVerifFile] = useState(null);
    const [isReplacingDoc, setIsReplacingDoc] = useState(false);
    const [uploadingDoc, setUploadingDoc] = useState(false);
    const [uploadSuccess, setUploadSuccess] = useState(false);
    const [uploadError, setUploadError] = useState('');
    const fileInputRef = useRef(null);

    // Fetch profile and enrollment info
    const loadProfileData = async () => {
        setLoading(true);
        setErrorMsg('');

        // Baseline prefill from current AuthContext so UI never shows empty
        if (user) {
            const isUserExt = Boolean(user.is_external === true || user.is_external === 1 || user.is_external === '1');
            setProfileData({
                full_name: user.full_name || '',
                student_id: user.student_id || user.academic_id || '',
                email: user.email || '',
                major: user.major || '',
                department: user.department || '',
                academic_year: user.academic_year || '',
                role: user.role || 'trainee',
                is_external: isUserExt,
                training_type: isUserExt ? 'external' : 'internal'
            });
            if (!isUserExt) {
                setActiveTab('profile');
            }
            if (user.final_track) {
                setTrainingData(prev => ({ ...prev, final_track: user.final_track }));
            }
            if (user.training_start_date) {
                setTrainingData(prev => ({ ...prev, training_start_date: formatDateForInput(user.training_start_date) }));
            }
            if (user.verification_doc_url || user.external_enrollment?.verification_doc_url) {
                setTrainingData(prev => ({
                    ...prev,
                    verification_doc_url: user.verification_doc_url || user.external_enrollment?.verification_doc_url || '',
                    verification_status: user.verification_status || user.external_enrollment?.verification_status || 'pending',
                    verification_feedback: user.verification_feedback || user.external_enrollment?.verification_feedback || ''
                }));
            }
        }

        try {
            const uidParam = user?.id || user?.uuid;
            const url = uidParam ? `/api/users/profile.php?id=${encodeURIComponent(uidParam)}` : '/api/users/profile.php';
            const res = await fetch(url, {
                headers: authHeaders(),
                credentials: 'include'
            });
            const data = await res.json();
            if (res.ok && data) {
                const isExt = Boolean(data.is_external === true || data.is_external === 1 || data.is_external === '1');
                setProfileData({
                    full_name: data.full_name || user?.full_name || '',
                    student_id: data.student_id || data.academic_id || user?.student_id || '',
                    email: data.email || user?.email || '',
                    major: data.major || user?.major || '',
                    department: data.department || user?.department || '',
                    academic_year: data.academic_year || user?.academic_year || '',
                    role: data.role || user?.role || 'trainee',
                    is_external: isExt,
                    training_type: isExt ? 'external' : 'internal'
                });
                if (!isExt) {
                    setActiveTab('profile');
                }

                if (data.available_providers && Array.isArray(data.available_providers) && data.available_providers.length > 0) {
                    setAvailableProviders(data.available_providers);
                } else {
                    setAvailableProviders(DEFAULT_OFFICIAL_PROVIDERS);
                }

                const act = data.active_training;
                const fetchedStartDate = formatDateForInput(data.training_start_date || act?.training_start_date || user?.training_start_date || '');
                const fetchedTrack = data.final_track || act?.final_track || user?.final_track || '';
                const fetchedDocUrl = data.verification_doc_url || act?.verification_doc_url || user?.verification_doc_url || user?.external_enrollment?.verification_doc_url || '';
                const fetchedVerifStatus = data.verification_status || act?.verification_status || user?.verification_status || user?.external_enrollment?.verification_status || 'pending';
                const fetchedFeedback = data.verification_feedback || act?.verification_feedback || user?.verification_feedback || user?.external_enrollment?.verification_feedback || '';

                setTrainingData(prev => ({
                    ...prev,
                    course_id: act?.course_id || prev.course_id || '',
                    training_start_date: fetchedStartDate || prev.training_start_date || '',
                    final_track: fetchedTrack || prev.final_track || '',
                    provider_type: act?.provider_id ? 'contracted' : (act?.custom_provider_name ? 'custom' : prev.provider_type),
                    provider_id: act?.provider_id ? String(act.provider_id) : (prev.provider_id || '1'),
                    custom_provider_name: act?.custom_provider_name || prev.custom_provider_name || '',
                    custom_provider_website: act?.custom_provider_website || prev.custom_provider_website || '',
                    custom_provider_linkedin: act?.custom_provider_linkedin || prev.custom_provider_linkedin || '',
                    verification_doc_url: fetchedDocUrl || prev.verification_doc_url || '',
                    verification_status: fetchedVerifStatus || prev.verification_status || 'pending',
                    verification_feedback: fetchedFeedback || prev.verification_feedback || ''
                }));
            }
        } catch (err) {
            console.error('Failed to fetch profile details:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadProfileData();
    }, [user]);

    // Save training data updates
    const handleSaveTraining = async (e) => {
        if (e) e.preventDefault();
        setSaving(true);
        setErrorMsg('');
        setSaveSuccess(false);

        try {
            const payload = {
                course_id: trainingData.course_id,
                training_start_date: trainingData.training_start_date,
                final_track: trainingData.final_track,
                provider_id: trainingData.provider_type === 'contracted' ? (trainingData.provider_id || '1') : null,
                custom_provider_name: trainingData.provider_type === 'custom' ? trainingData.custom_provider_name : '',
                custom_provider_website: trainingData.provider_type === 'custom' ? trainingData.custom_provider_website : '',
                custom_provider_linkedin: trainingData.provider_type === 'custom' ? trainingData.custom_provider_linkedin : ''
            };

            const res = await fetch('/api/users/profile.php', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(payload),
                credentials: 'include'
            });
            const data = await res.json();
            if (res.ok && (data.ok || data.success)) {
                setSaveSuccess(true);
                try {
                    const cacheStr = sessionStorage.getItem('erth_session_cache');
                    if (cacheStr) {
                        const cacheObj = JSON.parse(cacheStr);
                        if (cacheObj?.data?.user) {
                            cacheObj.data.user.training_start_date = trainingData.training_start_date;
                            cacheObj.data.user.final_track = trainingData.final_track;
                            sessionStorage.setItem('erth_session_cache', JSON.stringify(cacheObj));
                        }
                    }
                } catch (_) {}
                if (refreshProfile) refreshProfile();
                setTimeout(() => setSaveSuccess(false), 3500);
            } else {
                setErrorMsg(data.error || (lang === 'ar' ? 'حدث خطأ أثناء حفظ التعديلات' : 'Failed to save changes'));
            }
        } catch (err) {
            setErrorMsg(lang === 'ar' ? 'حدث خطأ أثناء حفظ التعديلات' : 'Error saving changes');
        } finally {
            setSaving(false);
        }
    };

    // Upload / update verification document
    const handleUploadVerificationDoc = async (e) => {
        e.preventDefault();
        if (!verifFile) {
            setUploadError(lang === 'ar' ? 'يرجى اختيار ملف الوثيقة أولاً' : 'Please select a document file first');
            return;
        }

        setUploadingDoc(true);
        setUploadError('');
        setUploadSuccess(false);

        try {
            const formData = new FormData();
            formData.append('verification_file', verifFile);
            if (trainingData.course_id) {
                formData.append('course_id', trainingData.course_id);
            }
            if (trainingData.provider_type === 'custom') {
                formData.append('custom_provider_name', trainingData.custom_provider_name);
                formData.append('custom_provider_website', trainingData.custom_provider_website);
                formData.append('custom_provider_linkedin', trainingData.custom_provider_linkedin);
            }

            const res = await fetch('/api/training/verification/upload.php', {
                method: 'POST',
                headers: authHeaders(),
                body: formData,
                credentials: 'include'
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setUploadSuccess(true);
                setVerifFile(null);
                setIsReplacingDoc(false);
                if (fileInputRef.current) fileInputRef.current.value = '';
                if (data.verification_doc_url) {
                    const newUrl = data.verification_doc_url;
                    setTrainingData(prev => ({
                        ...prev,
                        verification_doc_url: newUrl,
                        verification_status: 'pending',
                        verification_feedback: ''
                    }));
                    try {
                        const cacheStr = sessionStorage.getItem('erth_session_cache');
                        if (cacheStr) {
                            const cacheObj = JSON.parse(cacheStr);
                            if (cacheObj?.data?.user) {
                                cacheObj.data.user.verification_doc_url = newUrl;
                                cacheObj.data.user.verification_status = 'pending';
                                sessionStorage.setItem('erth_session_cache', JSON.stringify(cacheObj));
                            }
                        }
                    } catch (_) {}
                    if (user) {
                        user.verification_doc_url = newUrl;
                        user.verification_status = 'pending';
                    }
                }
                // Reload profile data to refresh document status
                loadProfileData();
                setTimeout(() => setUploadSuccess(false), 4000);
            } else {
                setUploadError(data.error || 'Failed to upload verification document');
            }
        } catch (err) {
            setUploadError(lang === 'ar' ? 'فشل رفع الملف، يرجى المحاولة مرة أخرى' : 'Failed to upload file');
        } finally {
            setUploadingDoc(false);
        }
    };

    if (loading && !profileData.full_name) {
        return (
            <div className="profile-loading-state">
                <Loader2 className="spin text-primary" size={36} />
                <p>{lang === 'ar' ? 'جاري تحميل الملف الشخصي...' : 'Loading profile...'}</p>
            </div>
        );
    }

    const initials = (profileData.full_name || user?.full_name || 'U')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(n => n[0])
        .join('')
        .toUpperCase();

    return (
        <div className="profile-page-container" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            {/* Top Banner / Hero Card */}
            <div className="profile-hero-card">
                <div className="profile-hero-main">
                    <div className="profile-avatar-circle">
                        {initials}
                    </div>
                    <div className="profile-hero-info">
                        <div className="profile-name-row">
                            <h2 className="profile-full-name">{profileData.full_name || 'Student Name'}</h2>
                            <span className="profile-role-badge">
                                {profileData.role === 'trainer' ? (lang === 'ar' ? 'مشرف تدريب' : 'Trainer') :
                                 profileData.role === 'admin' ? (lang === 'ar' ? 'مسؤول النظام' : 'Admin') :
                                 (lang === 'ar' ? 'متدرب ميداني' : 'Trainee')}
                            </span>
                        </div>
                        <div className="profile-meta-tags">
                            {profileData.student_id && (
                                <span className="profile-meta-chip">
                                    <GraduationCap size={14} />
                                    <strong>{profileData.student_id}</strong>
                                </span>
                            )}
                            <span className="profile-meta-chip">
                                <Mail size={14} />
                                {profileData.email}
                            </span>
                            {trainingData.final_track && (
                                <span className="profile-meta-chip profile-meta-chip--highlight">
                                    <Sparkles size={14} />
                                    {trainingData.final_track}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {isExternal && activeTab === 'training' && (
                    <div className="profile-hero-actions">
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleSaveTraining}
                            disabled={saving}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                        >
                            {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                            <span>{lang === 'ar' ? 'حفظ التعديلات' : 'Save Changes'}</span>
                        </button>
                    </div>
                )}
            </div>

            {/* Notifications / Alerts */}
            {saveSuccess && (
                <div className="profile-alert profile-alert--success">
                    <CheckCircle2 size={18} />
                    <span>{lang === 'ar' ? 'تم حفظ بيانات التدريب بنجاح!' : 'Training details saved successfully!'}</span>
                </div>
            )}
            {errorMsg && (
                <div className="profile-alert profile-alert--error">
                    <AlertCircle size={18} />
                    <span>{errorMsg}</span>
                </div>
            )}

            {/* Navigation Tabs */}
            {isExternal && (
                <div className="profile-nav-tabs">
                    <button
                        className={`profile-tab-btn ${activeTab === 'training' ? 'active' : ''}`}
                        onClick={() => setActiveTab('training')}
                    >
                        <Building2 size={17} />
                        <span>{lang === 'ar' ? 'بيانات التدريب الميداني والجهة' : 'Field Training & Provider'}</span>
                    </button>
                    <button
                        className={`profile-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
                        onClick={() => setActiveTab('profile')}
                    >
                        <UserCircle size={17} />
                        <span>{lang === 'ar' ? 'البيانات الشخصية والأكاديمية' : 'Personal & Academic Info'}</span>
                    </button>
                </div>
            )}

            {/* Tab 1: Field & External Training Details (Only visible to External Students) */}
            {isExternal && activeTab === 'training' && (
                <div className="profile-section-card">
                    <div className="profile-section-header">
                        <div className="profile-section-title">
                            <Building2 size={20} className="text-primary" />
                            <h3>{lang === 'ar' ? 'بيانات التدريب الميداني والجهة الخارجية' : 'Field Training & External Provider'}</h3>
                        </div>
                        <p className="profile-section-desc">
                            {lang === 'ar'
                                ? 'يمكنك هنا تعديل تاريخ بدء التدريب، وتحديد المسار التخصصي، واختيار جهة التدريب (ITI / NTI / DEPI أو الشركات الخاصة)، وتحديث وثيقة الإثبات.'
                                : 'Edit your training start date, technical track, training provider (ITI, NTI, DEPI, or Custom), and upload verification documents.'}
                        </p>
                    </div>

                    <form onSubmit={handleSaveTraining} className="profile-training-form">
                        {/* Training Start Date */}
                        <div className="form-group profile-highlight-field">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.9rem' }}>
                                <Calendar size={16} style={{ color: '#f59e0b' }} />
                                <span>{lang === 'ar' ? 'تاريخ بداية التدريب الفعلي (Training Start Date)' : 'Actual Training Start Date'}</span>
                            </label>
                            <input
                                type="date"
                                value={formatDateForInput(trainingData.training_start_date)}
                                onChange={e => setTrainingData({ ...trainingData, training_start_date: e.target.value })}
                                style={{ fontSize: '1rem', fontWeight: 600 }}
                            />
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                {lang === 'ar' ? 'تاريخ بدء أول يوم تدريب في الجهة المستضيفة.' : 'The official start date of your internship or training.'}
                            </span>
                        </div>

                        {/* Technical Track */}
                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.9rem' }}>
                                <Sparkles size={16} style={{ color: '#2563eb' }} />
                                <span>{lang === 'ar' ? 'المسار التقني التخصصي (Technical Track)' : 'Technical Track / Specialization'}</span>
                            </label>
                            <input
                                type="text"
                                value={trainingData.final_track}
                                onChange={e => setTrainingData({ ...trainingData, final_track: e.target.value })}
                                placeholder={lang === 'ar' ? 'مثال: Web Development / Embedded Systems' : 'e.g. Web Development, Embedded Systems'}
                            />
                            {/* Track preset chips */}
                            <div className="profile-track-chips">
                                {TRACK_PRESETS.map((tr) => (
                                    <button
                                        key={tr}
                                        type="button"
                                        className={`track-chip ${trainingData.final_track === tr ? 'active' : ''}`}
                                        onClick={() => setTrainingData({ ...trainingData, final_track: tr })}
                                    >
                                        {tr}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Provider Selection */}
                        <div className="form-group" style={{ marginTop: '0.5rem' }}>
                            <label style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.35rem' }}>
                                {lang === 'ar' ? 'جهة التدريب الميداني' : 'Training Host Provider'}
                            </label>
                            <div className="profile-provider-type-toggle">
                                <label className={`provider-radio-card ${trainingData.provider_type === 'contracted' ? 'active' : ''}`}>
                                    <input
                                        type="radio"
                                        name="provider_type"
                                        checked={trainingData.provider_type === 'contracted'}
                                        onChange={() => setTrainingData({ ...trainingData, provider_type: 'contracted' })}
                                    />
                                    <div className="provider-radio-content">
                                        <strong>{lang === 'ar' ? 'جهة حكومية معتمدة (ITI / NTI / DEPI)' : 'Official Partner (ITI / NTI / DEPI)'}</strong>
                                        <p>{lang === 'ar' ? 'معهد تكنولوجيا المعلومات أو المعهد القومي أو رواد مصر الرقمية' : 'Governmental contracted institutes'}</p>
                                    </div>
                                </label>

                                <label className={`provider-radio-card ${trainingData.provider_type === 'custom' ? 'active' : ''}`}>
                                    <input
                                        type="radio"
                                        name="provider_type"
                                        checked={trainingData.provider_type === 'custom'}
                                        onChange={() => setTrainingData({ ...trainingData, provider_type: 'custom' })}
                                    />
                                    <div className="provider-radio-content">
                                        <strong>{lang === 'ar' ? 'شركة خاصة أو جهة خارجية أخرى' : 'Private Company / Custom Host'}</strong>
                                        <p>{lang === 'ar' ? 'تدريب بشركة برمجيات خاصة أو مؤسسة صناعية' : 'Internship at a private software/tech company'}</p>
                                    </div>
                                </label>
                            </div>
                        </div>

                        {/* If Contracted Provider */}
                        {trainingData.provider_type === 'contracted' && (
                            <div className="form-group" style={{ marginTop: '0.75rem' }}>
                                <label style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.35rem' }}>
                                    {lang === 'ar' ? 'اختر الجهة المعتمدة' : 'Select Contracted Institute'}
                                </label>
                                <select
                                    value={trainingData.provider_id || '1'}
                                    onChange={e => setTrainingData({ ...trainingData, provider_id: e.target.value })}
                                    className="profile-provider-select"
                                >
                                    {availableProviders.map(p => (
                                        <option key={p.id} value={p.id}>
                                            {lang === 'ar' ? (p.name_ar ? `${p.name_ar} (${p.name})` : p.name) : `${p.name} — ${p.name_ar || ''}`}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {/* If Custom Provider */}
                        {trainingData.provider_type === 'custom' && (
                            <div className="profile-custom-provider-grid" style={{ marginTop: '0.75rem' }}>
                                <div className="form-group">
                                    <label>{lang === 'ar' ? 'اسم الشركة / المؤسسة' : 'Company / Entity Name'}</label>
                                    <input
                                        type="text"
                                        value={trainingData.custom_provider_name}
                                        onChange={e => setTrainingData({ ...trainingData, custom_provider_name: e.target.value })}
                                        placeholder={lang === 'ar' ? 'اسم جهة التدريب' : 'Host company name'}
                                        required={trainingData.provider_type === 'custom'}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>{lang === 'ar' ? 'الموقع الإلكتروني للجهة' : 'Company Website'}</label>
                                    <input
                                        type="url"
                                        value={trainingData.custom_provider_website}
                                        onChange={e => setTrainingData({ ...trainingData, custom_provider_website: e.target.value })}
                                        placeholder="https://company.com"
                                    />
                                </div>
                                <div className="form-group">
                                    <label>{lang === 'ar' ? 'رابط LinkedIn للجهة' : 'Company LinkedIn Profile'}</label>
                                    <input
                                        type="url"
                                        value={trainingData.custom_provider_linkedin}
                                        onChange={e => setTrainingData({ ...trainingData, custom_provider_linkedin: e.target.value })}
                                        placeholder="https://linkedin.com/company/..."
                                    />
                                </div>
                            </div>
                        )}

                        <div className="profile-form-footer" style={{ marginTop: '1.25rem' }}>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={saving}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                            >
                                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                                <span>{lang === 'ar' ? 'حفظ بيانات التدريب' : 'Save Training Details'}</span>
                            </button>
                        </div>
                    </form>

                    {/* Verification Document Upload & Status Box */}
                    <div className="profile-verification-card">
                        <div className="profile-verification-header">
                            <FileCheck size={22} className="text-primary" />
                            <div>
                                <h4>{lang === 'ar' ? 'وثيقة إثبات التدريب والاعتماد الميداني' : 'Verification Document & Audit Status'}</h4>
                                <p>{lang === 'ar' ? 'خطاب قبول التدريب أو شهادة إتمام التدريب الصادرة من الجهة المستضيفة (وثيقة واحدة رسمية).' : 'Official acceptance letter or completion certificate (single document per trainee).'}</p>
                            </div>
                        </div>

                        {/* CASE 1: Student has an existing uploaded document */}
                        {trainingData.verification_doc_url && !isReplacingDoc ? (
                            <div className="profile-current-doc-wrapper">
                                <div className="profile-current-doc-card">
                                    <div className="doc-main-details">
                                        <div className="doc-type-icon">
                                            <FileText size={28} className="text-primary" />
                                        </div>
                                        <div className="doc-meta-info">
                                            <strong className="doc-title">
                                                {lang === 'ar' ? 'وثيقة الإثبات المرفوعة' : 'Uploaded Verification Document'}
                                            </strong>
                                            <span className="doc-filename">
                                                {trainingData.verification_doc_url.split('/').pop() || 'verification_document'}
                                            </span>
                                            <div className="doc-status-badge-wrap">
                                                {trainingData.verification_status === 'approved' ? (
                                                    <span className="badge badge-approved" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                                        <CheckCircle2 size={13} />
                                                        {lang === 'ar' ? 'معتمد ومقبول رسمياً' : 'Approved & Verified'}
                                                    </span>
                                                ) : trainingData.verification_status === 'rejected' ? (
                                                    <span className="badge badge-rejected" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: '#fee2e2', color: '#dc2626' }}>
                                                        <XCircle size={13} />
                                                        {lang === 'ar' ? 'مرفوض - يلزم تصحيح الوثيقة' : 'Rejected'}
                                                    </span>
                                                ) : (
                                                    <span className="badge badge-pending" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: '#fef3c7', color: '#d97706' }}>
                                                        <Clock size={13} />
                                                        {lang === 'ar' ? 'قيد المراجعة والتدقيق' : 'Pending Review'}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="doc-actions-buttons">
                                        <a
                                            href={trainingData.verification_doc_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="btn btn-outline"
                                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                        >
                                            <Eye size={15} />
                                            <span>{lang === 'ar' ? 'معاينة / فتح الوثيقة' : 'View / Open Document'}</span>
                                        </a>

                                        <button
                                            type="button"
                                            className="btn btn-secondary"
                                            onClick={() => {
                                                setIsReplacingDoc(true);
                                                setVerifFile(null);
                                                setUploadError('');
                                            }}
                                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                        >
                                            <RefreshCw size={15} />
                                            <span>{lang === 'ar' ? 'تغيير أو استبدال الوثيقة' : 'Change / Replace File'}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Rejection Feedback Note if rejected */}
                                {trainingData.verification_status === 'rejected' && trainingData.verification_feedback && (
                                    <div className="profile-rejection-box" style={{ marginTop: '0.85rem' }}>
                                        <strong>{lang === 'ar' ? 'ملاحظة المشرف / سبب الرفض:' : 'Trainer Feedback / Reason:'}</strong>
                                        <p>{trainingData.verification_feedback}</p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            /* CASE 2: Upload new document OR replace existing document */
                            <div className="profile-upload-form-wrapper">
                                {trainingData.verification_doc_url && isReplacingDoc && (
                                    <div className="profile-replace-header">
                                        <span>{lang === 'ar' ? 'استبدال الوثيقة الحالية بوثيقة جديدة:' : 'Replace current document with a new file:'}</span>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => {
                                                setIsReplacingDoc(false);
                                                setVerifFile(null);
                                                setUploadError('');
                                            }}
                                        >
                                            {lang === 'ar' ? 'إلغاء التغيير والاحتفاظ بالوثيقة الحالية' : 'Cancel & Keep Current'}
                                        </button>
                                    </div>
                                )}

                                <form onSubmit={handleUploadVerificationDoc} className="profile-doc-upload-box">
                                    <div className="upload-input-wrap">
                                        <input
                                            type="file"
                                            ref={fileInputRef}
                                            accept=".pdf,.png,.jpg,.jpeg,.docx"
                                            onChange={e => setVerifFile(e.target.files[0] || null)}
                                            id="profile-verif-upload"
                                        />
                                        <label htmlFor="profile-verif-upload" className="upload-file-label">
                                            <Upload size={18} />
                                            <span>
                                                {verifFile ? verifFile.name : (lang === 'ar' ? 'اختر ملف الوثيقة (PDF, PNG, JPG, DOCX)' : 'Choose document file (PDF, PNG, JPG, DOCX)')}
                                            </span>
                                        </label>
                                    </div>

                                    <button
                                        type="submit"
                                        className="btn btn-primary"
                                        disabled={!verifFile || uploadingDoc}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                                    >
                                        {uploadingDoc ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
                                        <span>{isReplacingDoc ? (lang === 'ar' ? 'تأكيد استبدال الوثيقة' : 'Confirm & Replace') : (lang === 'ar' ? 'رفع وثيقة الإثبات' : 'Upload Verification Doc')}</span>
                                    </button>
                                </form>
                            </div>
                        )}

                        {uploadSuccess && (
                            <div className="profile-alert profile-alert--success" style={{ marginTop: '0.75rem' }}>
                                <CheckCircle2 size={16} />
                                <span>{lang === 'ar' ? 'تم حفظ وتحديث وثيقة الإثبات بنجاح!' : 'Verification document updated successfully!'}</span>
                            </div>
                        )}
                        {uploadError && (
                            <div className="profile-alert profile-alert--error" style={{ marginTop: '0.75rem' }}>
                                <AlertCircle size={16} />
                                <span>{uploadError}</span>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Tab 2: Personal & Academic Details (STRICTLY UNEDITABLE / READ-ONLY) */}
            {(!isExternal || activeTab === 'profile') && (
                <div className="profile-section-card">
                    <div className="profile-section-header">
                        <div className="profile-section-title">
                            <UserCircle size={20} className="text-primary" />
                            <h3>{lang === 'ar' ? 'البيانات الشخصية والأكاديمية الرسمية' : 'Official Personal & Academic Records'}</h3>
                        </div>
                        <p className="profile-section-desc">
                            {lang === 'ar'
                                ? 'هذه البيانات مستوردة وموثقة رسمياً من واقع سجلات شؤون الطلاب ولا يمكن تعديلها من قبل الطالب.'
                                : 'These records are officially verified from university student records and cannot be edited.'}
                        </p>
                    </div>

                    <div className="profile-info-banner">
                        <Info size={18} className="text-primary" />
                        <span>
                            {lang === 'ar'
                                ? 'البيانات الأكاديمية والاسم والرقم الجامعي محمية وموثقة عبر إدارة التدريب وشؤون الطلاب بجامعة المنصورة الجديدة.'
                                : 'Academic identity, student ID, and departmental records are managed institutionally by the University.'}
                        </span>
                    </div>

                    <div className="profile-form-grid" style={{ marginTop: '1.25rem' }}>
                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Lock size={13} style={{ opacity: 0.6 }} />
                                <span>{lang === 'ar' ? 'الاسم بالكامل' : 'Full Name'}</span>
                            </label>
                            <input
                                type="text"
                                value={profileData.full_name}
                                readOnly
                                disabled
                                className="profile-readonly-input"
                            />
                        </div>

                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Lock size={13} style={{ opacity: 0.6 }} />
                                <span>{lang === 'ar' ? 'الرقم الجامعي / الأكاديمي' : 'University Student ID'}</span>
                            </label>
                            <input
                                type="text"
                                value={profileData.student_id || '—'}
                                readOnly
                                disabled
                                className="profile-readonly-input"
                            />
                        </div>

                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Lock size={13} style={{ opacity: 0.6 }} />
                                <span>{lang === 'ar' ? 'البريد الإلكتروني المؤسسي' : 'Institutional Email'}</span>
                            </label>
                            <input
                                type="email"
                                value={profileData.email}
                                readOnly
                                disabled
                                className="profile-readonly-input"
                            />
                        </div>

                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Lock size={13} style={{ opacity: 0.6 }} />
                                <span>{lang === 'ar' ? 'الكلية / التخصص' : 'Faculty / Major'}</span>
                            </label>
                            <input
                                type="text"
                                value={profileData.major || '—'}
                                readOnly
                                disabled
                                className="profile-readonly-input"
                            />
                        </div>

                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Lock size={13} style={{ opacity: 0.6 }} />
                                <span>{lang === 'ar' ? 'القسم الأكاديمي' : 'Academic Department'}</span>
                            </label>
                            <input
                                type="text"
                                value={profileData.department || '—'}
                                readOnly
                                disabled
                                className="profile-readonly-input"
                            />
                        </div>

                        <div className="form-group">
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Lock size={13} style={{ opacity: 0.6 }} />
                                <span>{lang === 'ar' ? 'الفرقة الدراسية' : 'Academic Year'}</span>
                            </label>
                            <input
                                type="text"
                                value={
                                    profileData.academic_year === '1' ? (lang === 'ar' ? 'الفرقة الأولى (Year 1)' : 'Year 1') :
                                    profileData.academic_year === '2' ? (lang === 'ar' ? 'الفرقة الثانية (Year 2)' : 'Year 2') :
                                    profileData.academic_year === '3' ? (lang === 'ar' ? 'الفرقة الثالثة (Year 3)' : 'Year 3') :
                                    profileData.academic_year === '4' ? (lang === 'ar' ? 'الفرقة الرابعة (Year 4)' : 'Year 4') :
                                    (profileData.academic_year || '—')
                                }
                                readOnly
                                disabled
                                className="profile-readonly-input"
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
