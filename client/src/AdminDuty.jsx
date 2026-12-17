import { useState, useEffect } from 'react';
import { CalendarBlank, ShieldCheck } from '@phosphor-icons/react';
import { Form, Input, send, useCopy } from './Market.jsx';
import { useAuth, useResource, Notice, useNoticeFocus } from './shared.jsx';
import { dutyLabel } from './AdminTeam.jsx';
import './duty.css';

const stamp = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16);
const localDate = (date) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(date));

export function AdminDuty({ team, me, refresh }) {
  const l = useCopy(),
    { user } = useAuth(),
    shifts = useResource('/admin/shifts');
  useNoticeFocus('shift', !!shifts.data);
  const manager = me.level === 'root' || (me.level === 'region' && me.duty === 'lead');
  const members = team.filter((v) => v.activated && v.duty !== 'finance');
  const [person, filter] = useState(''),
    [confirm, setConfirm] = useState(null);
  const [start] = useState(() => Math.floor(Date.now() / 60000) * 60000);
  const rows = shifts.data || [],
    visible = rows.filter((s) => !person || s.user_id === person);
  const onDuty = rows.filter((s) => s.running);
  function update() {
    shifts.reload();
    refresh();
    setConfirm(null);
  }
  useEffect(() => {
    const timer = setInterval(shifts.reload, 60000);
    return () => clearInterval(timer);
  }, [shifts.reload]);
  return (
    <details id="shift" className="market-section duty">
      <summary>
        <CalendarBlank size={20} />
        {l('Lịch trực', 'Duty roster')} · {onDuty.length} {l('đang trực', 'on duty')}
      </summary>
      <p>
        {l(
          'Giờ Việt Nam (UTC+7). Hệ thống ưu tiên đúng địa bàn và người trực chính còn chỗ, sau đó xét người dự phòng và cấp trên. Vụ chưa xong được chuyển giao khi hết ca.',
          'Vietnam time (UTC+7). Available local primary staff take priority, then backups and higher tiers. Unfinished work is handed over at shift end.',
        )}
      </p>
      {manager && (
        <details className="new-shift">
          <summary>{l('Phân ca trực', 'Schedule a shift')}</summary>
          <Form
            submit={l('Lưu lịch trực', 'Save shifts')}
            run={(b) =>
              send('/admin/shifts', {
                ...b,
                start: b.start + ':00+07:00',
                end: b.end + ':00+07:00',
                capacity: Number(b.capacity),
                weeks: Number(b.weeks),
              })
            }
            after={(_, form) => {
              form.reset();
              filter('');
              update();
            }}
          >
            <Input name="userId" label={l('Người trực', 'Administrator')} required>
              <option value="">{l('Chọn người phụ trách', 'Choose staff')}</option>
              {members.map((b) => (
                <option value={b.user_id} key={b.user_id}>
                  {b.name} · {b.email} · {b.name_vi || b.region || dutyLabel(b, l)}
                  {b.backup ? l(' · dự phòng', ' · backup') : ''}
                  {!b.mfa ? l(' · chờ 2FA', ' · needs 2FA') : ''}
                </option>
              ))}
            </Input>
            <div className="market-grid">
              <Input
                name="start"
                label={l('Bắt đầu', 'Start')}
                type="datetime-local"
                defaultValue={stamp(start)}
                required
              />
              <Input
                name="end"
                label={l('Kết thúc', 'End')}
                type="datetime-local"
                defaultValue={stamp(start + 8 * 3600000)}
                required
              />
              <Input
                name="capacity"
                type="number"
                min="1"
                max="100"
                defaultValue={10}
                required
                label={l('Giới hạn vụ cùng lúc', 'Concurrent case limit')}
              />
              <Input name="weeks" label={l('Lặp hàng tuần', 'Weekly repeat')} defaultValue="1">
                {Array.from({ length: 8 }, (_, i) => (
                  <option value={i + 1} key={i}>
                    {i ? l(i + 1 + ' tuần', i + 1 + ' weeks') : l('Chỉ ca này', 'Once')}
                  </option>
                ))}
              </Input>
            </div>
            <p>
              {l(
                'Mỗi ca tối đa 24 giờ. Chỉ người đã liên kết 2FA mới được tự động giao việc. Hệ thống kiểm tra khoảng mỗi phút.',
                'Up to 24 hours per shift. Auto-assignment requires 2FA enrollment and runs about once a minute.',
              )}
            </p>
          </Form>
        </details>
      )}
      <div className="duty-controls">
        {manager && (
          <Input
            label={l('Xem lịch của', 'Show shifts for')}
            value={person}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">{l('Tất cả nhân sự', 'All staff')}</option>
            {members.map((b) => (
              <option key={b.user_id} value={b.user_id}>
                {b.name} · {b.email}
              </option>
            ))}
          </Input>
        )}
        <button className="text-button" onClick={update}>
          {l('Cập nhật lịch', 'Refresh roster')}
        </button>
      </div>
      <Notice error={shifts.error} />
      {!shifts.loading && !visible.length && (
        <p>
          {l(
            'Chưa có ca trực hiện tại hoặc sắp tới. Vẫn có thể nhận vụ thủ công.',
            'No active or upcoming shifts. Manual claims remain available.',
          )}
        </p>
      )}
      {visible.map((s) => (
        <div className="market-row" key={s.id} id={'shift-' + s.id}>
          <div className="admin-roles">
            <strong>
              {s.name}
              {s.user_id === user.id ? l(' (bạn)', ' (you)') : ''}
            </strong>
            <span>{s.running ? l('Đang trực', 'On duty') : l('Sắp tới', 'Upcoming')}</span>
            {!team.find((t) => t.user_id === s.user_id)?.mfa && (
              <span>
                {l('Chưa thể nhận việc tự động · Cần 2FA', 'Auto-assignment paused · 2FA required')}
              </span>
            )}
            {s.backup && <span>{l('Dự phòng', 'Backup')}</span>}
          </div>
          <p>
            {localDate(s.starts_at)} – {localDate(s.ends_at)}
          </p>
          <p>
            {dutyLabel(s, l)} · {s.assigned}/{s.capacity} {l('vụ', 'cases')}
          </p>
          {manager &&
            (confirm === s.id ? (
              <Form
                inline
                primary={false}
                submit={l('Xác nhận hủy ca', 'Confirm cancellation')}
                run={() => send('/admin/shifts/' + s.id, {}, 'DELETE')}
                after={update}
              >
                <button className="text-button" type="button" onClick={() => setConfirm(null)}>
                  {l('Giữ ca', 'Keep shift')}
                </button>
              </Form>
            ) : (
              <button className="text-button" onClick={() => setConfirm(s.id)}>
                {l('Hủy ca', 'Cancel shift')}
              </button>
            ))}
        </div>
      ))}
    </details>
  );
}

export function RecoveryDesk() {
  const l = useCopy(),
    { user } = useAuth(),
    queue = useResource('/admin/recoveries'),
    [notice, setNotice] = useState(null);
  useNoticeFocus('recovery', !!queue.data);
  return (
    <details id="recovery" className="market-section duty">
      <summary>
        <ShieldCheck size={20} />
        {l('Khôi phục 2FA', '2FA recovery')} · {queue.data?.length || 0}
      </summary>
      <p>
        {l(
          'Chỉ duyệt sau khi đối chiếu trực tiếp hoặc gọi lại qua số liên hệ đã lưu của tổ chức. Không yêu cầu người dùng gửi QR, mã hay ảnh giấy tờ.',
          'Verify in person or call back on a known number from the organization’s records. Never ask for QR codes, security codes or identity images.',
        )}
      </p>
      <button className="text-button" onClick={queue.reload}>
        {l('Làm mới yêu cầu', 'Refresh requests')}
      </button>
      <Notice error={queue.error} />
      {notice && <p role="status">{notice}</p>}
      {queue.data?.length === 0 && (
        <p>{l('Không có yêu cầu chờ duyệt.', 'No pending requests.')}</p>
      )}
      {queue.data?.map((r) => (
        <div key={r.id} id={'recovery-' + r.id} className="market-row">
          <strong>
            {r.name} · {r.email}
          </strong>
          <p>
            {dutyLabel(r, l)} · {l('Hạn duyệt', 'Review by')} {localDate(r.expires_at)} (UTC+7)
          </p>
          {r.user_id === user.id ? (
            <p>{l('Cần người khác xét duyệt.', 'Another root must review.')}</p>
          ) : (
            <Form
              submit={l('Xác nhận quyết định', 'Confirm decision')}
              run={(b) => send('/admin/recoveries/' + r.id, b, 'PATCH')}
              after={(result) => {
                setNotice(
                  result.deliveryFailed
                    ? l(
                        'Đã ghi nhận quyết định nhưng gửi email thất bại. Hãy báo kết quả qua kênh đã xác minh.',
                        'Decision saved. Email failed. Contact the owner via a verified channel.',
                      )
                    : l('Đã ghi nhận quyết định.', 'Decision saved.'),
                );
                queue.reload();
              }}
            >
              <div className="market-grid">
                <Input name="method" label={l('Đối chiếu danh tính', 'Identity check')} required>
                  <option value="unconfirmed">{l('Chưa đủ căn cứ', 'Not verified')}</option>
                  <option value="in_person">{l('Đã gặp trực tiếp', 'Verified in person')}</option>
                  <option value="known_channel">
                    {l('Đã gọi lại số có sẵn', 'Verified by callback')}
                  </option>
                </Input>
                <Input name="decision" label={l('Quyết định', 'Decision')} required>
                  <option value="">{l('Chọn', 'Select')}</option>
                  <option value="approve">{l('Duyệt khôi phục', 'Approve recovery')}</option>
                  <option value="reject">{l('Từ chối', 'Reject')}</option>
                </Input>
              </div>
              <Input
                name="code"
                label={l('Mã Authenticator mới của bạn', 'Your fresh Authenticator code')}
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
              />
              <p>
                {l(
                  'Khi duyệt, hệ thống thu hồi phiên, vô hiệu hóa thiết bị và mã dự phòng cũ. Chủ tài khoản có 30 phút để đăng nhập lại và liên kết thiết bị mới.',
                  'Approval revokes sessions and disables the old device and recovery codes. The owner has 30 minutes to sign in again and pair a new device.',
                )}
              </p>
            </Form>
          )}
        </div>
      ))}
    </details>
  );
}
