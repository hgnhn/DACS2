import { useState } from 'react';
import { ResourceState, useResource, useAuth } from './shared.jsx';
import { Form, Input, City, money, send, useCopy } from './Market.jsx';

function labels(l) {
  return {
    lead: l('Điều phối và xử lý chung', 'General management'),
    moderation: l('Kiểm duyệt nội dung', 'Content moderation'),
    verification: l('Xác minh doanh nghiệp và chứng chỉ', 'Companies and credentials'),
    appeals: l('Xử lý khiếu nại', 'Appeals'),
    finance: l('Tài chính', 'Finance'),
  };
}
export function dutyLabel(a, l) {
  return a?.level === 'root' ? l('Quản trị tối cao', 'Root administrator') : labels(l)[a?.duty];
}
function Duty({ level, member }) {
  const l = useCopy(),
    names = labels(l);
  return (
    <>
      <Input
        name="duty"
        label={l('Nghiệp vụ', 'Responsibility')}
        key={level}
        defaultValue={member?.duty || 'moderation'}
      >
        {(level === 'national'
          ? ['moderation', 'verification', 'appeals', 'finance']
          : ['moderation', 'verification', 'lead']
        ).map((k) => (
          <option value={k} key={k}>
            {names[k]}
          </option>
        ))}
      </Input>
      <Input
        name="backup"
        label={l('Phân công', 'Staffing')}
        defaultValue={member?.backup ? 'yes' : 'no'}
      >
        <option value="no">{l('Phụ trách chính', 'Primary')}</option>
        <option value="yes">{l('Dự phòng', 'Backup')}</option>
      </Input>
    </>
  );
}
export function AdminTeam({ a, roles, team, refresh }) {
  const l = useCopy(),
    [level, setLevel] = useState('city'),
    [invite, setInvite] = useState(null);
  const root = a?.level === 'root',
    manage = root || (a?.level === 'region' && a.duty === 'lead');
  const fields = (b) => ({ ...b, backup: b.backup === 'yes' });
  const invited = (data, form) => {
    setInvite(data);
    form.reset();
    refresh();
  };
  return (
    <details className="market-section admin-team">
      <summary>
        {l('Nhân sự và phân quyền', 'Team and permissions')} · {team.data?.length || 0}
      </summary>
      {manage && (
        <>
          <p>
            {l(
              'Quyền áp dụng trong địa bàn được chọn. Người dự phòng có thể xử lý cùng hàng chờ. Chỉ người điều phối miền mới được quản lý cấp tỉnh.',
              'Permissions apply within the selected territory. Backups share the queue. Regional leads manage local staff.',
            )}
          </p>
          <details>
            <summary>{l('Mời quản trị viên', 'Invite an administrator')}</summary>
            <Form
              submit={l('Tạo lời mời', 'Create invitation')}
              run={(b) => send('/admin/assignments', fields(b))}
              after={invited}
            >
              <div className="market-grid">
                <Input name="name" required label={l('Họ tên', 'Full name')} />
                <Input name="email" required type="email" label="Email" />
                <Input
                  name="level"
                  label={l('Cấp quản trị', 'Level')}
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                >
                  <option value="city">{roles.city}</option>
                  {root && <option value="region">{roles.region}</option>}
                  {root && <option value="national">{roles.national}</option>}
                </Input>
                {level === 'city' ? (
                  <City required region={a?.region} />
                ) : level === 'region' ? (
                  <Input name="region" label={roles.region}>
                    <option value="north">{l('Miền Bắc', 'North')}</option>
                    <option value="central">{l('Miền Trung', 'Central')}</option>
                    <option value="south">{l('Miền Nam', 'South')}</option>
                  </Input>
                ) : null}
                <Duty level={level} />
              </div>
            </Form>
          </details>
          {invite && (
            <div role="status" className="market-row">
              {invite.demoLink ? (
                <>
                  <p>
                    {l(
                      'Hộp thư mô phỏng · Liên kết dùng một lần trong 24 giờ. Mở trong cửa sổ riêng.',
                      'Demo mailbox · One-use link valid for 24 hours. Open in a private window.',
                    )}
                  </p>
                  <a href={invite.demoLink}>{invite.demoLink}</a>
                </>
              ) : invite.deliveryFailed ? (
                l(
                  'Gửi thư thất bại. Kiểm tra SMTP và chọn gửi lại lời mời.',
                  'Delivery failed. Check SMTP and resend.',
                )
              ) : (
                l('Đã gửi lời mời qua email.', 'Invitation sent by email.')
              )}
              <button type="button" className="text-button" onClick={() => setInvite(null)}>
                {l('Đóng', 'Close')}
              </button>
            </div>
          )}
        </>
      )}
      <ResourceState resource={team}>
        {team.data?.map((b) => (
          <div className="market-row" key={b.user_id}>
            <strong>
              {b.name} · {roles[b.level]} {b.region || b.name_vi}
            </strong>
            <p>{b.email}</p>
            <div className="admin-roles">
              <span>{dutyLabel(b, l)}</span>
              {b.backup && <span>{l('Dự phòng', 'Backup')}</span>}
              <span>
                {!b.activated
                  ? l('Chờ kích hoạt', 'Invited')
                  : b.mfa
                    ? l('Đã bật 2FA', '2FA enabled')
                    : l('Chờ liên kết 2FA', '2FA setup pending')}
              </span>
            </div>
            {b.duty !== 'finance' && (
              <p>
                {b.assigned} {l('đang nhận', 'assigned')} · {b.resolved}{' '}
                {l('đã xử lý trong 7 ngày', 'resolved in 7 days')}
              </p>
            )}
            {manage && (root ? b.level !== 'root' : b.level === 'city') && (
              <details>
                <summary>{l('Quản lý quyền', 'Manage access')}</summary>
                {!b.activated && (
                  <Form
                    submit={l('Gửi lại lời mời', 'Resend invitation')}
                    run={() => send('/admin/assignments/' + b.user_id + '/invite')}
                    after={invited}
                  />
                )}
                <Form
                  submit={l('Lưu phân quyền', 'Save permissions')}
                  run={(v) => send('/admin/assignments/' + b.user_id, fields(v), 'PATCH')}
                  after={refresh}
                >
                  <div className="market-grid">
                    <Duty member={b} level={b.level} />
                  </div>
                  <p>
                    {l(
                      'Đổi nghiệp vụ sẽ đăng xuất người này, hủy ca đang trực và các ca sắp tới, rồi trả các vụ đang nhận về hàng chờ.',
                      'Changing duties ends sessions, cancels active and upcoming shifts and releases assigned cases.',
                    )}
                  </p>
                </Form>
                <Form
                  primary={false}
                  submit={l('Thu hồi quyền', 'Revoke access')}
                  run={() => send('/admin/assignments/' + b.user_id, {}, 'DELETE')}
                  after={() => {
                    setInvite(null);
                    refresh();
                  }}
                >
                  <label>
                    <input type="checkbox" required />{' '}
                    {l('Xác nhận khóa tài khoản này', 'Confirm account suspension')}
                  </label>
                </Form>
              </details>
            )}
          </div>
        ))}
      </ResourceState>
    </details>
  );
}

export function Finance({ root }) {
  const l = useCopy(),
    { user } = useAuth(),
    revenue = useResource('/admin/revenue'),
    plans = useResource('/pricing-plans'),
    data = revenue.data;
  const reload = () => {
    revenue.reload();
    plans.reload();
  };
  return (
    <details open={!root} className="market-section admin-finance">
      <summary>
        {l('Tài chính', 'Finance')} · {money(data?.total || 0)}
      </summary>
      <p>
        {l(
          'Đổi giá và hoàn tiền cần một quản trị viên tối cao khác người đề xuất phê duyệt.',
          'Price changes and refunds require approval by a root administrator other than the requester.',
        )}
      </p>
      <button className="text-button" onClick={reload}>
        {l('Làm mới', 'Refresh')}
      </button>
      <ResourceState resource={revenue}>
        <h3>
          {l('Chờ phê duyệt', 'Pending approval')} ({data?.pending.length})
        </h3>
        {data?.pending.map((item) => (
          <div className="market-row" key={item.id}>
            <strong>
              {item.kind === 'pricing' ? l('Đổi giá', 'Change price') : l('Hoàn tiền', 'Refund')} ·{' '}
              {money(item.amount)}
            </strong>
            <p>
              {item.name} · {item.target} · {new Date(item.created_at).toLocaleString()}
            </p>
            {root && item.requester !== user.id && (
              <Form
                inline
                submit={l('Xác nhận quyết định', 'Confirm decision')}
                run={(b) => send('/admin/finance-reviews/' + item.id, b, 'PATCH')}
                after={reload}
              >
                <Input name="decision" label={l('Quyết định', 'Decision')} required>
                  <option value="">{l('Chọn', 'Select')}</option>
                  <option value="approve">{l('Duyệt', 'Approve')}</option>
                  <option value="reject">{l('Từ chối', 'Reject')}</option>
                </Input>
              </Form>
            )}
          </div>
        ))}
        <h3>{l('Phí đăng tuyển', 'Posting fees')}</h3>
        {plans.data?.map((p) => (
          <Form
            key={p.code + '-' + p.price}
            inline
            submit={l('Đề xuất giá', 'Propose price')}
            run={(b) => send('/admin/pricing/' + p.code, { price: +b.price }, 'PATCH')}
            after={reload}
          >
            <Input
              name="price"
              type="number"
              min="1000"
              max="100000000"
              required
              label={p.code + ' (₫)'}
              defaultValue={p.price}
            />
          </Form>
        ))}
        <Form
          inline
          submit={l('Đề xuất hoàn tiền mô phỏng', 'Propose simulated refund')}
          run={(b) => send('/admin/refunds/' + b.id)}
          after={reload}
        >
          <label className="market-input">
            {l('Mã đơn đã thanh toán', 'Paid order ID')}
            <input name="id" list="paid-orders" required />
            <datalist id="paid-orders">
              {data?.orders.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.title} · {money(o.amount)}
                </option>
              ))}
            </datalist>
          </label>
        </Form>
      </ResourceState>
    </details>
  );
}
