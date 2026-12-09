import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  IdCard,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  COUNTRIES,
  DOCUMENT_TYPE_LABELS,
  type IdDocumentType,
  type UserProfile,
} from '../shared/auth';

interface ProfileViewProps {
  user: UserProfile;
  onUpdateProfile: (params: {
    fullName: string;
    country: string;
    phone: string;
    dateOfBirth: string;
  }) => Promise<void>;
  onSubmitVerification: (params: {
    documentType: IdDocumentType;
    documentNumber: string;
    issuingCountry: string;
    frontPhotoDataUrl: string;
    backPhotoDataUrl: string;
  }) => Promise<void>;
  onLogout: () => Promise<void>;
}

interface UploadFieldState {
  fileName: string;
  sizeLabel: string;
  mime: string;
  dataUrl: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  onUpdateProfile,
  onSubmitVerification,
  onLogout,
}) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [country, setCountry] = useState(user.country || 'United States');
  const [phone, setPhone] = useState(user.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(user.dateOfBirth || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // KYC ID Card Document & Photo Upload State
  const [documentType, setDocumentType] = useState<IdDocumentType>(
    user.kycSubmission?.documentType ?? 'national_id'
  );
  const [documentNumber, setDocumentNumber] = useState('');
  const [issuingCountry, setIssuingCountry] = useState(
    user.kycSubmission?.issuingCountry ?? (user.country || 'United States')
  );
  const [frontPhoto, setFrontPhoto] = useState<UploadFieldState | null>(null);
  const [backPhoto, setBackPhoto] = useState<UploadFieldState | null>(null);
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [kycMsg, setKycMsg] = useState<string | null>(null);
  const [kycError, setKycError] = useState<string | null>(null);

  const initials = user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileError(null);
    setSavingProfile(true);
    try {
      await onUpdateProfile({ fullName, country, phone, dateOfBirth });
      setProfileMsg('Profile details saved.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFilePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<UploadFieldState | null>>,
    allowPdf: boolean
  ) => {
    setKycError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setKycError(`${file.name} exceeds the 5 MB limit.`);
      return;
    }
    const allowedImages = ['image/jpeg', 'image/png', 'image/webp'];
    const allowed = allowPdf ? [...allowedImages, 'application/pdf'] : allowedImages;
    if (!allowed.includes(file.type)) {
      setKycError(
        allowPdf
          ? 'Accepted formats: JPG, PNG, WebP, or PDF.'
          : 'ID photo must be JPG, PNG, or WebP.'
      );
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setter({
        fileName: file.name,
        sizeLabel: formatBytes(file.size),
        mime: file.type,
        dataUrl,
      });
    } catch {
      setKycError(`Could not read ${file.name}.`);
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycMsg(null);
    setKycError(null);

    if (documentNumber.trim().length < 5) {
      setKycError('Enter a valid ID document number (minimum 5 characters).');
      return;
    }
    if (!frontPhoto || !backPhoto) {
      setKycError('Please upload both ID Front Photo and ID Back Photo.');
      return;
    }

    setSubmittingKyc(true);
    try {
      await onSubmitVerification({
        documentType,
        documentNumber: documentNumber.trim(),
        issuingCountry,
        frontPhotoDataUrl: frontPhoto.dataUrl,
        backPhotoDataUrl: backPhoto.dataUrl,
      });
      setKycMsg('ID verification documents submitted and queued for review.');
      setDocumentNumber('');
      setFrontPhoto(null);
      setBackPhoto(null);
    } catch (err) {
      setKycError(err instanceof Error ? err.message : 'Verification upload failed.');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const renderStatusBadge = () => {
    if (user.kycStatus === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00c853]">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          Verified Account
        </span>
      );
    }
    if (user.kycStatus === 'PENDING_REVIEW') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400">
          <Clock className="w-4 h-4" aria-hidden="true" />
          Under Review
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
        <ShieldAlert className="w-4 h-4 text-amber-400" aria-hidden="true" />
        Unverified Account
      </span>
    );
  };

  const renderUploadSlot = (params: {
    id: string;
    label: string;
    helper: string;
    accept: string;
    allowPdf: boolean;
    value: UploadFieldState | null;
    onClear: () => void;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  }) => {
    return (
      <div className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <label htmlFor={params.id} className="block text-xs font-semibold text-white">
              {params.label}
            </label>
            <span className="text-[11px] text-slate-400">{params.helper}</span>
          </div>
          {params.value && (
            <button
              type="button"
              onClick={params.onClear}
              aria-label={`Remove ${params.label}`}
              className="text-xs text-slate-400 hover:text-[#ff1744] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Remove
            </button>
          )}
        </div>

        {params.value ? (
          <div className="flex items-center gap-3 bg-[#151a21] border border-white/[0.08] rounded-lg p-2.5">
            <img
              src={params.value.dataUrl}
              alt={params.label}
              className="w-16 h-12 object-cover rounded border border-white/[0.1] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-white truncate">{params.value.fileName}</div>
              <div className="text-[11px] font-mono text-slate-400">{params.value.sizeLabel}</div>
            </div>
            <CheckCircle2 className="w-4 h-4 text-[#00c853] shrink-0" aria-hidden="true" />
          </div>
        ) : (
          <label
            htmlFor={params.id}
            className="border border-dashed border-white/[0.16] hover:border-[#00c853]/60 rounded-lg py-5 px-4 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer transition-colors"
          >
            <Upload className="w-5 h-5 text-slate-400" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-200">Click to upload file</span>
            <span className="text-[11px] text-slate-500">
              {params.allowPdf ? 'JPG, PNG, WebP, or PDF (max 5 MB)' : 'JPG, PNG, or WebP (max 5 MB)'}
            </span>
          </label>
        )}

        <input
          id={params.id}
          type="file"
          accept={params.accept}
          onChange={params.onChange}
          className="sr-only"
        />
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-auto p-5 lg:p-8">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        {/* Account Header */}
        <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#00c853]/15 border border-[#00c853]/40 flex items-center justify-center text-lg font-bold text-[#00c853] shrink-0">
              {initials || <User className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1
                  className="text-xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {user.fullName}
                </h1>
                {renderStatusBadge()}
              </div>
              <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                <span>{user.email}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">ID {user.id.slice(0, 12)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Joined{' '}
                  {new Date(user.createdAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onLogout()}
            className="px-4 py-2 rounded-xl bg-[#0b0e11] hover:bg-white/[0.06] border border-white/[0.1] text-xs font-semibold text-slate-200 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Personal Information Form */}
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="lg:col-span-5 bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div>
              <h2
                className="text-base font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Profile Information
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Keep your legal name and contact information accurate for verification.
              </p>
            </div>

            <div>
              <label htmlFor="profile-fullname" className="block text-xs font-medium text-slate-300 mb-1.5">
                Full Legal Name
              </label>
              <input
                id="profile-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profile-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                id="profile-email"
                type="email"
                value={user.email}
                readOnly
                className="w-full h-10 bg-[#0b0e11]/60 border border-white/[0.06] rounded-xl px-3.5 text-sm text-slate-400 cursor-not-allowed"
              />
            </div>

            <div>
              <label htmlFor="profile-country" className="block text-xs font-medium text-slate-300 mb-1.5">
                Country
              </label>
              <select
                id="profile-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="profile-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Phone Number
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555 000 0000"
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="profile-dob" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Date of Birth
                </label>
                <input
                  id="profile-dob"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm text-white focus:outline-none"
                />
              </div>
            </div>

            {profileError && (
              <div role="alert" className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2">
                {profileError}
              </div>
            )}
            {profileMsg && (
              <div role="status" className="text-xs text-[#00c853] bg-[#00c853]/10 border border-[#00c853]/30 rounded-lg px-3 py-2">
                {profileMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="h-11 rounded-xl bg-white hover:bg-slate-200 disabled:opacity-50 text-[#0b0e11] font-bold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          {/* Account Verification: Permanent Verified State or ID Card Document & Photo Upload Form */}
          <div className="lg:col-span-7 bg-[#151a21] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  className="text-base font-bold text-white flex items-center gap-2"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  <IdCard className="w-4 h-4 text-[#00c853]" aria-hidden="true" />
                  Account Verification (KYC)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {user.kycStatus === 'VERIFIED'
                    ? 'Your identity has been verified and locked permanently on your account.'
                    : 'Upload clear front and back photos of your government-issued ID card.'}
                </p>
              </div>
              {renderStatusBadge()}
            </div>

            {user.kycSubmission && (
              <div
                data-testid="kyc-submission-summary"
                className="bg-[#0b0e11] border border-white/[0.08] rounded-xl p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Verification Record</span>
                  {renderStatusBadge()}
                </div>
                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                  <span>{DOCUMENT_TYPE_LABELS[user.kycSubmission.documentType]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-200">
                    {user.kycSubmission.maskedDocumentNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{user.kycSubmission.issuingCountry}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Submitted{' '}
                    {new Date(user.kycSubmission.submittedAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
                {(user.kycSubmission.hasFrontPhoto ||
                  user.kycSubmission.hasBackPhoto ||
                  user.kycSubmission.hasDocumentFile) && (
                  <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-[#00c853]">
                    {user.kycSubmission.hasFrontPhoto && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ID Front Photo on file
                      </span>
                    )}
                    {user.kycSubmission.hasBackPhoto && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ID Back Photo on file
                      </span>
                    )}
                    {user.kycSubmission.hasDocumentFile && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ID Document on file
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {user.kycStatus === 'VERIFIED' ? (
              <div
                data-testid="kyc-verified-card"
                className="bg-[#00c853]/10 border border-[#00c853]/35 rounded-xl p-5 flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#00c853]/20 flex items-center justify-center text-[#00c853] shrink-0">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-bold text-white">
                    Account Verified &amp; Protected
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Your account KYC status is verified. You can log out and sign back in anytime without repeating ID verification.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitKyc(e)} className="flex flex-col gap-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="kyc-doc-type" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Document Type
                    </label>
                    <select
                      id="kyc-doc-type"
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value as IdDocumentType)}
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3 text-sm text-white focus:outline-none"
                    >
                      <option value="national_id">National ID Card</option>
                      <option value="passport">Passport</option>
                      <option value="drivers_license">Driver&apos;s License</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="kyc-doc-number" className="block text-xs font-medium text-slate-300 mb-1.5">
                      ID / Document Number
                    </label>
                    <input
                      id="kyc-doc-number"
                      type="text"
                      required
                      value={documentNumber}
                      onChange={(e) => setDocumentNumber(e.target.value)}
                      placeholder="e.g. NID99281744"
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3.5 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="kyc-issuing-country" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Issuing Country
                    </label>
                    <select
                      id="kyc-issuing-country"
                      value={issuingCountry}
                      onChange={(e) => setIssuingCountry(e.target.value)}
                      className="w-full h-10 bg-[#0b0e11] border border-white/[0.09] focus:border-[#00c853]/60 rounded-xl px-3 text-sm text-white focus:outline-none"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {renderUploadSlot({
                    id: 'kyc-front-upload',
                    label: 'ID Card Front Photo',
                    helper: 'Clear color photo of front side',
                    accept: 'image/jpeg,image/png,image/webp',
                    allowPdf: false,
                    value: frontPhoto,
                    onClear: () => setFrontPhoto(null),
                    onChange: (e) => void handleFilePick(e, setFrontPhoto, false),
                  })}

                  {renderUploadSlot({
                    id: 'kyc-back-upload',
                    label: 'ID Card Back Photo',
                    helper: 'Clear color photo of back side',
                    accept: 'image/jpeg,image/png,image/webp',
                    allowPdf: false,
                    value: backPhoto,
                    onClear: () => setBackPhoto(null),
                    onChange: (e) => void handleFilePick(e, setBackPhoto, false),
                  })}
                </div>

                {kycError && (
                  <div role="alert" className="text-xs text-[#ff6b81] bg-[#ff1744]/10 border border-[#ff1744]/30 rounded-lg px-3 py-2">
                    {kycError}
                  </div>
                )}

                {kycMsg && (
                  <div role="status" className="flex items-center gap-2 text-xs text-[#00c853] bg-[#00c853]/10 border border-[#00c853]/30 rounded-lg px-3 py-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{kycMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingKyc}
                  className="h-12 rounded-xl bg-[#00c853] hover:bg-[#00db5b] disabled:opacity-50 text-[#04140a] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {submittingKyc ? 'Uploading Documents...' : 'Submit Verification Documents'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
