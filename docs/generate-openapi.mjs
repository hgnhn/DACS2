// Contract authoring source; run after changing the implemented Express routes.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
const ref = name => ({ $ref: `#/components/schemas/${name}` });
const string = {type:'string'}, integer = {type:'integer'}, uuid = {type:'string',format:'uuid'}, date = {type:'string',format:'date'}, time = {type:'string',format:'date-time'};
const enumeration = values => ({type:'string',enum:values});
const nullable = schema => ({anyOf:[schema,{type:'null'}]});
const object = (properties,required=[]) => ({type:'object',properties,...(required.length?{required}:{}),additionalProperties:false});
const array = items => ({type:'array',items});
const text = max => ({type:'string',maxLength:max});
const role = enumeration(['candidate','employer','admin']);
const jobStatus = enumeration(['draft','published','closed']);
const appStatus = enumeration(['submitted','reviewing','interview_invited','accepted','rejected','withdrawn','hired']);
const screeningResponses={...array(object({question:{...text(240),minLength:1},answer:{...text(1500),minLength:1}},['question','answer'])),maxItems:5};
const jobFields = {questions:{...array({...text(240),minLength:1}),maxItems:5},requiredSkills:array(text(40)),requiredCertificate:text(160),title:text(200),description:text(16000),requirements:text(12000),benefits:text(8000),categoryId:nullable(uuid),cityId:nullable(uuid),employmentType:nullable(enumeration(['full_time','part_time','internship'])),workMode:nullable(enumeration(['onsite','hybrid','remote'])),requiredExperience:{type:'integer',minimum:0,maximum:50},salaryMin:nullable({type:'integer',minimum:0,maximum:1000000000}),salaryMax:nullable({type:'integer',minimum:0,maximum:1000000000}),address:text(500),lat:nullable({type:'number',minimum:-90,maximum:90}),lng:nullable({type:'number',minimum:-180,maximum:180}),deadline:nullable(date)};
const companyFields = {name:{type:'string',minLength:2,maxLength:160},description:text(6000),website:{type:'string',description:'Chuỗi rỗng hoặc URL HTTP/HTTPS',maxLength:1000},contactEmail:{type:'string',description:'Chuỗi rỗng hoặc email',maxLength:254},phone:text(40)};
const resumeSections = {headline:text(160),location:text(160),portfolio:text(500),projects:text(3000),languages:text(500),credentials:text(1500),achievements:text(1500)};
const skills = {type:'array',maxItems:10,items:{type:'string',minLength:1,maxLength:40},description:'Danh sách theo thứ tự ưu tiên; chuẩn hóa NFC/khoảng trắng và bỏ trùng không phân biệt hoa thường. Không dịch nội dung.'};
const schemas = {
 Error:object({error:object({code:string,message:string,fields:{type:'object',additionalProperties:string}},['code','message'])},['error']),
 User:object({id:uuid,name:string,email:{type:'string',format:'email'},role,verified:{type:'boolean'}},['id','name','email','role']),
 Register:object({name:{type:'string',minLength:2,maxLength:120},email:{type:'string',format:'email',maxLength:254},password:{type:'string',minLength:12,maxLength:128},role:enumeration(['candidate','employer'])},['name','email','password','role']),
 Login:object({email:{type:'string',format:'email',maxLength:254},password:{type:'string',minLength:1,maxLength:128}},['email','password']),
 Password:object({currentPassword:{type:'string',minLength:1,maxLength:128},newPassword:{type:'string',minLength:12,maxLength:128}},['currentPassword','newPassword']),
 Profile:object({...resumeSections,profileRevision:{...text(64),readOnly:true},activeCvId:{...nullable(uuid),readOnly:true},photoVersion:{...nullable(uuid),readOnly:true},template:enumeration(['basic','professional','student']),history:array(object({kind:enumeration(['experience','education']),title:string,organization:string,period:string,description:string})),name:text(120),phone:text(40),bio:text(3000),education:text(6000),experience:text(6000),skills}),
 CompanyInput:object(companyFields,Object.keys(companyFields)),CompanyPatch:object(companyFields),
 Company:object({id:uuid,...companyFields,verification:string,cityId:nullable(uuid)}),CompanyPublic:object({id:uuid,...companyFields,jobs:array(ref('Job'))}),
 CatalogItem:object({id:uuid,region:nullable(string),code:string,nameVi:string,nameEn:string}),
 Catalogs:object({cities:array(ref('CatalogItem')),categories:array(ref('CatalogItem')),employmentTypes:array(string),workModes:array(string)}),
 JobInput:object({...jobFields,status:enumeration(['draft','published'])}),JobPatch:object(jobFields),
 Job:object({id:uuid,relatedTerm:{type:'string',description:'Nhóm kỹ năng hoặc nghề giúp tìm thấy tin khi không khớp trực tiếp từ khóa.'},featured:{type:'boolean'},...jobFields,status:jobStatus,dueAt:nullable(time),hidden:{type:'boolean'},publishedAt:nullable(time),createdAt:time,updatedAt:time,company:object({id:uuid,name:string,description:string,website:string,contactEmail:string}),canApply:{type:'boolean'},distanceKm:{type:'number'},hiddenReason:string,applicationCount:integer,ownerId:uuid,savedAt:time}),
 CV:object({id:uuid,generated:{type:'boolean'},originalName:string,size:{type:'integer',minimum:1,maximum:5242880},archived:{type:'boolean'},createdAt:time}),
 ApplicationInput:object({reviewedCvId:uuid,cvId:nullable(uuid),responses:screeningResponses,profileRevision:text(64),contact:object({name:{...text(120),minLength:2},phone:text(40)},['name','phone']),expectedSource:nullable(uuid),certificateIds:array(uuid),coverLetter:{...text(6000),default:''}}),
 CandidateSnapshot:{type:'object',description:'Thông tin tài khoản và dữ liệu đã chọn khi nộp. Khi dùng CV tải lên, bỏ qua nội dung biểu mẫu riêng. Snapshot cũ không có skills hiển thị là chưa cung cấp; không điền từ hồ sơ hiện tại.',properties:{...resumeSections,reviewedCvId:uuid,responses:screeningResponses,id:uuid,name:string,email:string,role,source:string,phone:string,bio:string,education:string,experience:string,skills}},
 ApplicationEvent:object({id:uuid,fromStatus:nullable(appStatus),toStatus:appStatus,note:string,createdAt:time,actorRole:role}),
 Application:object({id:uuid,jobId:uuid,status:appStatus,viewedAt:nullable(time),downloadedAt:nullable(time),jobTitle:string,companyName:string,createdAt:time,updatedAt:time,jobSnapshot:ref('Job'),certificates:array(object({id:uuid,name:string})),cvId:nullable(uuid),coverLetter:string,candidateSnapshot:ref('CandidateSnapshot'),candidateId:uuid,cv:nullable(ref('CV')),events:array(ref('ApplicationEvent'))}),
 WithdrawnApplication:{...object({id:uuid,jobId:uuid,status:enumeration(['withdrawn','rejected']),createdAt:time,updatedAt:time,jobTitle:string,companyName:string},['id','jobId','status','createdAt','updatedAt']),description:'Metadata lịch sử; jobTitle/companyName lấy từ tin/công ty hiện tại, không phải snapshot. Tuyệt đối không contact/CV/candidateId/snapshot/coverLetter/events.'},
 ApplicationStatus:object({status:enumeration(['reviewing','interview_invited','accepted','rejected']),expectedStatus:appStatus,note:{...text(3000),default:''}},['status','expectedStatus']),
 Withdraw:object({expectedStatus:appStatus},['expectedStatus']),
 JobStatus:object({status:enumeration(['published','closed']),expectedStatus:jobStatus},['status']),
 Archive:object({archived:{type:'boolean',default:true}}),
 ReportInput:object({reason:{type:'string',minLength:2,maxLength:160},description:{...text(3000),default:''}},['reason']),
 Report:object({id:uuid,jobId:uuid,jobTitle:string,reporterId:uuid,reporterName:string,reason:string,description:string,status:enumeration(['pending','dismissed','job_hidden']),resolutionNote:string,createdAt:time,handledAt:nullable(time)}),
 ReportAction:object({action:enumeration(['dismiss','hide_job']),note:{...text(3000),default:''}},['action']),
 Moderation:object({hidden:{type:'boolean'},reason:{...text(3000),default:''}},['hidden']),
 UserStatus:object({status:enumeration(['active','blocked']),reason:{...text(3000),default:''}},['status']),
 AdminUser:object({id:uuid,name:string,email:string,role,status:enumeration(['active','blocked']),createdAt:time}),
 PageMeta:object({page:integer,pageSize:integer,total:integer,totalPages:integer}),
 MapMeta:object({totalMappable:integer,truncated:{type:'boolean'},limit:{type:'integer',const:200}}),
 Stats:object({users:integer,candidates:integer,employers:integer,jobs:integer,activeJobs:integer,applications:integer,pendingReports:integer}),
 SavedUnavailable:object({id:uuid,unavailable:{type:'boolean',const:true},status:jobStatus,canApply:{type:'boolean',const:false},savedAt:time})
};
const csrf = {name:'X-CSRF-Token',in:'header',required:true,description:'Token từ GET /auth/csrf, lấy lại sau login/register vì session được tạo lại; đổi mật khẩu hủy session',schema:string};
const pathId = {name:'id',in:'path',required:true,schema:uuid};
const query = (name,schema,description='') => ({name,in:'query',schema,...(description?{description}:{})});
const pages = [query('page',{type:'integer',minimum:1,maximum:100000,default:1}),query('pageSize',{type:'integer',minimum:1,maximum:50,default:20})];
const search = [query('q',text(200),'Tìm trong tiêu đề, công ty, mô tả, yêu cầu và kỹ năng, không phân biệt hoa thường hay dấu. Kỹ năng đã biết còn khớp với các vị trí liên quan.'),query('cityId',uuid),query('categoryId',uuid),query('employmentType',enumeration(['full_time','part_time','internship'])),query('workMode',enumeration(['onsite','hybrid','remote'])),query('maxRequiredExperience',{type:'number',minimum:0,maximum:50}),query('salaryMin',{type:'number',minimum:0,maximum:1000000000}),query('salaryMax',{type:'number',minimum:0,maximum:1000000000}),query('lat',{type:'number',minimum:-90,maximum:90}),query('lng',{type:'number',minimum:-180,maximum:180}),query('radiusKm',{type:'number',enum:[3,5,10,20,50]},'lat/lng/radius phải đủ bộ; khoảng cách đường thẳng'),query('sort',{type:'string',enum:['relevance','newest','salary_desc','distance_asc']},'Mặc định relevance khi có từ khóa, newest khi không có từ khóa. distance_asc cần điểm tìm kiếm.'),...pages];
const paths = {};
const envelope = (data,meta) => object({data,...(meta?{meta}: {})},['data']);
function operation(method,path,{summary,permission='public',body,data={type:'null'},status=200,meta,parameters=[],description='',errors=[]}) {
 const authenticated = permission !== 'public';
 const responses = {[status]:{description:'Thành công',content:{'application/json':{schema:envelope(data,meta)}}}};
 for (const code of new Set([400,403,422,500,...(authenticated?[401,404]:[]),...errors])) responses[code] = {$ref:`#/components/responses/Error${code}`};
 const mutate = !['get','head'].includes(method);
 const op={summary,description:`Quyền: ${permission}. ${description}`.trim(),tags:[path.split('/')[1]],security:authenticated?[{sessionCookie:[]}]:[],parameters:[...parameters,...(mutate?[csrf]:[])],responses};
 if (path.includes('{id}'))op.parameters.unshift(pathId);
 if (body)op.requestBody={required:true,content:{'application/json':{schema:body}}};
 (paths[path] ||= {})[method]=op;
 return op;
}
operation('get','/auth/csrf',{summary:'Tạo/đọc token CSRF',data:object({token:string},['token'])});
operation('get','/auth/me',{summary:'User phiên hiện tại hoặc null',data:nullable(ref('User')),description:'Không trả 401 khi chưa login; data=null.'});
operation('post','/auth/register',{summary:'Đăng ký và gửi mã xác minh email',body:ref('Register'),data:ref('User'),status:201,errors:[409,429,503],description:'Phiên mới chỉ có quyền xác minh, xem trạng thái, danh mục và đăng xuất. Gửi mã 6 chữ số có hiệu lực trong 10 phút.'});
operation('post','/auth/login',{summary:'Đăng nhập, regenerate session',body:ref('Login'),data:ref('User'),errors:[401,429,503],description:'Lấy CAPTCHA với action=login. Sai email/password hoặc blocked cùng trả INVALID_CREDENTIALS. Rate40/IP và10/email mỗi15phút.'});
operation('post','/auth/logout',{summary:'Hủy session'});
operation('patch','/me/password',{summary:'Đổi mật khẩu',permission:'authenticated',body:ref('Password'),description:'Tăng authVersion, vô hiệu mọi session kể cả hiện tại; data=null và yêu cầu login mới.'});
operation('get','/catalogs',{summary:'Danh mục có tên vi/en',data:ref('Catalogs')});
operation('get','/jobs',{summary:'Tìm việc còn hoạt động',data:array(ref('Job')),meta:ref('PageMeta'),parameters:search,description:'AND filters. Lương giao nhau, loại NULL khi lọc. sort có id làm tie-break. GPS không lưu vào browser URL/log.'});
operation('get','/jobs/map',{summary:'Tìm tọa độ với điều kiện chung',data:array(ref('Job')),meta:ref('MapMeta'),parameters:search,description:'Tối đa200 việc có tọa độ; page/pageSize không giới hạn bản đồ.'});
operation('get','/jobs/{id}',{summary:'Chi tiết việc public',data:ref('Job'),errors:[404],description:'Closed/expired xem được nếu không hidden/owner blocked. canApply quyết định nhận hồ sơ.'});
operation('get','/companies/{id}',{summary:'Company và tin đang tuyển public',data:ref('CompanyPublic'),errors:[404]});
operation('get','/me/profile',{summary:'Hồ sơ cá nhân',permission:'candidate own',data:ref('Profile')});
operation('patch','/me/profile',{summary:'Sửa hồ sơ, không sửa snapshot cũ',permission:'candidate own',body:ref('Profile'),data:ref('Profile'),description:'skills không gửi thì giữ nguyên; [] xóa toàn bộ. Tối đa 10 kỹ năng, 40 ký tự mỗi kỹ năng.'});
operation('get','/employer/company',{summary:'Company của employer',permission:'employer own',data:ref('Company'),description:'404 khi chưa tạo.'});
operation('post','/employer/company',{summary:'Tạo một company',permission:'employer own',body:ref('CompanyInput'),data:ref('Company'),status:201,errors:[409]});
operation('patch','/employer/company',{summary:'Sửa company',permission:'employer own',body:ref('CompanyPatch'),data:ref('Company')});
operation('get','/employer/jobs',{summary:'Tin của employer',permission:'employer own',data:array(ref('Job')),meta:ref('PageMeta'),parameters:[...pages,query('status',jobStatus)]});
operation('get','/employer/jobs/{id}',{summary:'Chi tiết own tin kể cả draft/hidden',permission:'employer own',data:ref('Job')});
operation('post','/employer/jobs',{summary:'Tạo bản nháp trước khi thanh toán',permission:'employer own',body:ref('JobInput'),data:ref('Job'),status:201,errors:[409],description:'Draft có thể thiếu nội dung. Đăng trực tiếp bị chặn. Thanh toán tin đã lưu để xuất bản. Deadline hết ngày Asia/Ho_Chi_Minh.'});
operation('patch','/employer/jobs/{id}',{summary:'Sửa own tin chưa closed',permission:'employer own',body:ref('JobPatch'),data:ref('Job'),errors:[409],description:'Không nhận status ở endpoint này. Validate dữ liệu sau merge current+patch.'});
operation('patch','/employer/jobs/{id}/status',{summary:'Đóng tin. Xuất bản trực tiếp bị chặn',permission:'employer own',body:ref('JobStatus'),data:ref('Job'),errors:[409],description:'Không reopen. expectedStatus optional cho job; khóa job cùng apply/hide.'});
operation('get','/me/cvs',{summary:'Liệt kê CV kể cả archive',permission:'candidate own',data:array(ref('CV'))});
const uploadOp=operation('post','/me/cvs',{summary:'Tải lên PDF, DOCX hoặc ảnh JPG, PNG',parameters:[query('use',enumeration(['1']))],permission:'candidate own',data:ref('CV'),status:201,errors:[409,429],description:'Tối đa 5 MiB, 20 tệp và 100 MiB gồm cả bản lưu trữ. Ảnh chuyển thành PDF một trang. DOCX chỉ giữ chữ và được chuyển thành PDF. Dùng use=1 để chọn ngay cho các đơn sau.'});
uploadOp.requestBody={required:true,content:{'multipart/form-data':{schema:object({file:{type:'string',format:'binary',description:'PDF/DOCX/JPG/PNG <=5242880 bytes'}},['file'])}}};
operation('patch','/me/cvs/{id}/archive',{summary:'Lưu trữ hoặc dùng lại CV',permission:'candidate own',body:ref('Archive'),data:ref('CV'),description:'Không xóa file; archived không dùng cho đơn mới.'});
function download(path,permission,description) {
 const op=operation('get',path,{summary:'Tải CV attachment',permission,description});
 if(path.startsWith('/employer'))op.parameters.push({in:'header',name:'X-CV-Preview',schema:enumeration(['1']),description:'Xem trước trong ứng dụng, không ghi lượt tải.'});
 op.responses['200']={description:'PDF private, Cache-Control no-store, Content-Disposition attachment',content:{'application/pdf':{schema:{type:'string',format:'binary'}}}};
}
download('/me/cvs/{id}/download','candidate own','Ứng viên tải own CV kể cả archived.');
operation('get','/me/saved-jobs',{summary:'Tin đã lưu own',permission:'candidate own',data:array({oneOf:[ref('Job'),ref('SavedUnavailable')]}),meta:ref('PageMeta'),parameters:pages,description:'Hidden/owner blocked chỉ metadata unavailable; closed/expired giữ nhãn.'});
for(const method of ['put','delete']){
 const op=operation(method,'/me/saved-jobs/{jobId}',{summary:method==='put'?'Lưu việc idempotent':'Bỏ lưu idempotent',permission:'candidate own',data:object({jobId:uuid,saved:{type:'boolean'}})});
 op.parameters.unshift({name:'jobId',in:'path',required:true,schema:uuid});
}
operation('post','/jobs/{id}/applications',{summary:'Ứng tuyển một lần',permission:'candidate own',body:ref('ApplicationInput'),data:ref('Application'),status:201,errors:[409,422],description:'Bỏ cvId để dùng bản mặc định, gửi null cho biểu mẫu hoặc ID cho một tệp riêng. Gửi profileRevision để kiểm tra thay đổi biểu mẫu. Khi dùng tệp, bắt buộc gửi profileRevision và reviewedCvId trùng ID tệp được xác nhận. Chặn tệp thiếu trang. Trả 422 CV_IDENTITY_MISMATCH nếu thiếu tên hoặc email, thông tin mâu thuẫn hoặc sai khác tài khoản đã xác minh và số đã lưu. Áp dụng cả khi nhận lời mời. Trả lời đủ câu hỏi theo đúng thứ tự. expectedSource là ID của CV đang dùng hoặc null cho biểu mẫu. Nếu nguồn thay đổi, trả lỗi 409. Khóa owner/job/candidate/CV; snapshot và event atomic. UNIQUE vẫn chặn sau withdraw.'});
const appFilters=[...pages,query('status',appStatus),query('jobId',uuid)];
const employerApplication={oneOf:[ref('Application'),ref('WithdrawnApplication')]};
operation('get','/me/applications',{summary:'Đơn của ứng viên',permission:'candidate own',data:array(ref('Application')),meta:ref('PageMeta'),parameters:appFilters});
operation('get','/me/applications/{id}',{summary:'Own đơn và lịch sử đầy đủ',permission:'candidate own',data:ref('Application')});
operation('patch','/me/applications/{id}/withdraw',{summary:'Rút đơn chưa kết thúc',permission:'candidate own',body:ref('Withdraw'),data:ref('Application'),errors:[409],description:'expectedStatus bắt buộc; accepted/rejected/withdrawn kết thúc.'});
operation('get','/employer/applications',{summary:'Ứng viên vào own jobs',permission:'employer own job',data:array(employerApplication),meta:ref('PageMeta'),parameters:[...appFilters,query('q',text(120))],description:'q tìm chuỗi con bỏ dấu và không phân biệt hoa thường trong tên hoặc từng kỹ năng trong snapshot. Kết quả tìm theo q loại đơn đã rút. Nếu không có q, đơn đã rút chỉ trả metadata lịch sử, không snapshot/contact/CV/coverLetter.'});
operation('get','/employer/applications/{id}',{summary:'Own applicant, privacy sau withdraw',permission:'employer own job',data:employerApplication});
download('/employer/applications/{id}/cv','employer own job','Dùng cho tải xuống và fetch nhị phân để xem bằng PDF.js. Express hỗ trợ HEAD cùng kiểm tra quyền để revalidate viewer. 404 sau withdrawn; khóa hàng application trong khi gửi file để tuần tự hóa với withdraw. Admin không quyền; private,no-store.');
operation('patch','/employer/applications/{id}/status',{summary:'Xử lý own application',permission:'employer own job',body:ref('ApplicationStatus'),data:employerApplication,errors:[409],description:'expectedStatus bắt buộc. interview_invited cần note. UPDATE+event atomic.'});
operation('post','/jobs/{id}/reports',{summary:'Báo cáo tin public',permission:'candidate',body:ref('ReportInput'),data:object({id:uuid,status:{type:'string',const:'pending'},createdAt:time}),status:201});
operation('get','/admin/stats',{summary:'Thống kê số lượng',permission:'admin',data:ref('Stats')});
operation('get','/admin/jobs',{summary:'Tin mọi trạng thái',permission:'admin',data:array(ref('Job')),meta:ref('PageMeta'),parameters:[...pages,query('status',jobStatus),query('hidden',enumeration(['true','false']))]});
operation('patch','/admin/jobs/{id}/moderation',{summary:'Ẩn hoặc khôi phục tin',permission:'admin',body:ref('Moderation'),data:ref('Job'),description:'hidden=true cần reason; flag và audit atomic; không reopen closed.'});
operation('get','/admin/users',{summary:'Danh sách users',permission:'admin',data:array(ref('AdminUser')),meta:ref('PageMeta'),parameters:[...pages,query('role',role),query('status',enumeration(['active','blocked']))]});
operation('patch','/admin/users/{id}/status',{summary:'Khóa hoặc mở khóa user',permission:'admin',body:ref('UserStatus'),data:object({id:uuid,name:string,email:string,role,status:enumeration(['active','blocked'])}),description:'Không khóa admin. Cả block/unblock tăng authVersion; session cũ không revive.'});
operation('get','/admin/reports',{summary:'Báo cáo tin',permission:'admin',data:array(ref('Report')),meta:ref('PageMeta'),parameters:[...pages,query('status',enumeration(['pending','dismissed','job_hidden']))]});
operation('patch','/admin/reports/{id}',{summary:'Dismiss hoặc hide_job',permission:'admin',body:ref('ReportAction'),data:object({id:uuid,jobId:uuid,status:enumeration(['dismissed','job_hidden']),resolutionNote:string,handledAt:time}),errors:[409],description:'Report phải pending; hide job + report handled + audit atomic.'});
for(const action of ['login','register'])paths['/auth/'+action].post.parameters.push({name:'X-Challenge',in:'header',required:true,schema:string,description:'CAPTCHA dùng một lần cho '+action});
const v2=[
 ['get','/me/cvs/{id}/fields','Đọc dữ liệu đề xuất từ CV của tôi'],
 ['put','/me/profile/source','Chọn bản ứng tuyển',object({cvId:nullable(uuid)},['cvId'])],
 ['put','/me/profile/photo','Thêm ảnh JPG hoặc PNG đến 5 MiB'],
 ['get','/me/profile/photo','Xem ảnh chân dung của tôi'],
 ['delete','/me/profile/photo','Gỡ ảnh chân dung'],
 ['get','/me/resume/download','Xuất tài liệu từ biểu mẫu hoặc CV có lớp chữ'],
 ['get','/auth/challenge','CAPTCHA ảnh trên localhost hoặc khóa công khai Turnstile'],
 ['get','/me/verification','Trạng thái xác minh và phạm vi của phiên'],
 ['post','/auth/resend-verification','Gửi lại sau 60 giây, tối đa 3 mã trong 15 phút'],
 ['post','/auth/verify-email','Xác minh mã một lần, tối đa 5 lần thử',object({code:{type:'string',pattern:'^[0-9]{6}$'}},['code'])],
 ['post','/employer/verification','Đề nghị xác minh doanh nghiệp',object({cityId:uuid,registration:string},['cityId','registration'])],
 ['get','/admin/assignments','Nhân sự trong phạm vi quản lý'],
 ['post','/admin/assignments','Tạo quản trị viên cấp dưới',object({level:enumeration(['region','city']),email:string,name:string,password:string,region:string,cityId:uuid}),201],
 ['delete','/admin/assignments/{id}','Thu hồi quyền quản trị'],
 ['get','/admin/overview','Thống kê kiểm duyệt theo phạm vi'],
 ['patch','/me/applications/{id}/confirm','Ứng viên xác nhận nhận việc',object({expectedStatus:enumeration(['accepted'])},['expectedStatus'])],
 ['get','/admin/moderation-cases/{id}/evidence','Tải minh chứng khi đã nhận vụ việc'],
 ['get','/admin/moderation-cases','Hàng chờ theo địa bàn'],
 ['patch','/admin/moderation-cases/{id}','Nhận, chuyển cấp hoặc giải quyết vụ việc',object({action:enumeration(['claim','escalate','hide','dismiss','approve','reject','restore','request_block']),note:text(2000)},['action'])],
 ['post','/me/appeals/{id}','Khiếu nại theo mã vụ việc',object({reason:string},['reason'])],
 ['get','/admin/revenue','Tổng giao dịch sau hoàn tiền'],
 ['get','/admin/audit','Nhật ký quản trị'],
 ['patch','/admin/pricing/{code}','Thay giá một gói',object({price:integer},['price'])],
 ['post','/admin/refunds/{id}','Hoàn tiền mô phỏng'],
 ['get','/pricing-plans','Gói đăng tuyển'],
 ['get','/payment-orders','Lịch sử đơn thanh toán'],
 ['post','/payment-orders','Tạo đơn cho bản nháp',object({jobId:uuid,plan:string},['jobId','plan']),201],
 ['post','/payment-orders/{id}/simulate','Mô phỏng thanh toán local',object({paid:{type:'boolean'}},['paid'])],
 ['post','/me/profile/import','Đọc PDF thành bản nháp'],
 ['post','/me/profile/export','Tạo CV từ hồ sơ đã lưu',object({template:enumeration(['basic','student','professional'])})],
 ['get','/me/certificates','Danh sách minh chứng'],
 ['post','/me/certificates','Tải minh chứng',null,201],
 ['get','/employer/applications/{id}/certificates/{certificateId}','Tải minh chứng đã chia sẻ'],
 ['get','/me/talent-listing','Hồ sơ chờ việc của tôi'],
 ['put','/me/talent-listing','Cập nhật nhu cầu và quyền chia sẻ',object({skills,expectedSource:nullable(uuid),preferences:{type:'object'},recommendations:{type:'boolean'},useProfileMatch:{type:'boolean'},matchFrequency:enumeration(['daily','frequent']),status:string})],
 ['patch','/me/talent-listing/status','Đặt trạng thái hồ sơ',object({status:enumeration(['active','paused','draft','filled'])})],
 ['get','/me/recommendations/jobs','Gợi ý việc làm còn tuyển và lịch quét'],
 ['post','/me/recommendations/refresh','Xếp lịch quét thị trường ngay',null,202],
 ['post','/me/recommendations/demo','Thử thông báo cho tài khoản mẫu cục bộ'],
 ['put','/me/recommendations/jobs/{id}/dismiss','Bỏ qua việc làm trong gợi ý và thông báo'],
 ['delete','/me/recommendations/jobs/{id}/dismiss','Hoàn tác bỏ qua việc làm'],
 ['get','/employer/talents','Tìm ứng viên ẩn danh'],
 ['get','/employer/jobs/{id}/matches','Ứng viên phù hợp với tin'],
 ['post','/employer/invitations','Mời ứng tuyển',object({listingId:uuid,jobId:uuid},['listingId','jobId']),201],
 ['get','/me/invitations','Lời mời nhận được'],
 ['patch','/me/invitations/{id}','Phản hồi lời mời',object({...schemas.ApplicationInput.properties,action:enumeration(['accept','decline','block','report']),reason:string},['action'])],
 ['post','/employer/talents/{id}/reports','Báo cáo hồ sơ',object({reason:string},['reason'])],
 ['get','/me/notifications','Danh sách thông báo'],
 ['patch','/me/notifications/{id}/read','Đánh dấu đã đọc']
];
for(const [method,path,summary,body,status] of v2){
 const permission=['/pricing-plans','/auth/challenge'].includes(path)?'public':path.startsWith('/admin')?'admin trong phạm vi':path.startsWith('/employer')||path.startsWith('/payment')?'employer':'authenticated owner';
 const op=operation(method,path,{summary,body,status,permission,data:{},errors:[409,429]});
 for(const p of ['code','certificateId'])if(path.includes('{'+p+'}'))op.parameters.push({in:'path',name:p,required:true,schema:p==='code'?string:uuid});
 if((method==='post'&&['/me/profile/import','/me/certificates'].includes(path))||(method==='put'&&path==='/me/profile/photo')){
 const file={type:'string',format:'binary'};
 op.requestBody={required:true,content:{'multipart/form-data':{schema:path!=='/me/certificates'?object({file},['file']):object({file,cityId:uuid,name:string,issuer:string,issued:date,expires:date,serial:string},['name','file'])}}};
 }
 if(method==='get'&&['/me/resume/download','/me/profile/photo'].includes(path)){
 const mime=path.endsWith('photo')?['image/jpeg']:['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'];
 op.responses[200]={description:'Tệp riêng tư',content:Object.fromEntries(mime.map(m=>[m,{schema:{type:'string',format:'binary'}}]))};
 if(path.endsWith('download'))op.parameters.push({...query('format',enumeration(['pdf','docx','txt'])),required:true},query('cvId',uuid),query('template',enumeration(['basic','professional','student'])),query('photo',enumeration(['0','1'])));
 }
 if(path.endsWith('{certificateId}')||path.endsWith('/evidence'))op.responses[200]={description:'Tài liệu riêng tư',content:{'application/octet-stream':{schema:{type:'string',format:'binary'}}}};
 if(path.endsWith('/matches')||path==='/employer/talents')op.parameters.push(...pages,query('q',text(60),'Tìm theo kỹ năng công khai hoặc vị trí. Ưu tiên khớp trực tiếp. Hồ sơ khớp gián tiếp trả về các kỹ năng liên quan trong relatedSkills.'),query('cityId',uuid),query('category',uuid),query('salary',integer),query('years',integer),query('type',string),query('available',date),query('km',integer),query('cert',enumeration(['yes','verified'])));
 if(path==='/me/invitations/{id}')op.responses[201]={description:'Đã nhận lời và tạo đơn',content:{'application/json':{schema:object({data:ref('Application')})}}};
 if(path==='/admin/moderation-cases')op.parameters.push(query('closed',string),query('offset',integer));
}
paths['/auth/challenge'].get.parameters.push(query('action',{...enumeration(['login','register']),default:'register'}));
paths['/auth/challenge'].get.responses[200].content['application/json'].schema=envelope({oneOf:[object({siteKey:string},['siteKey']),object({id:uuid,image:string},['id','image'])]});
paths['/me/verification'].get.responses[200].content['application/json'].schema=envelope(object({verified:{type:'boolean'},demo:{type:'boolean'},demoMail:{type:'boolean'},assignment:{type:'object'},expiresIn:integer,retryIn:integer,demoCode:{type:'string',description:'Chỉ có trong hộp thư thử nghiệm cục bộ.'}}));
for(const op of [paths['/auth/challenge'].get,paths['/auth/resend-verification'].post])op.responses[503]={$ref:'#/components/responses/Error503'};
const responses={};
const errorDescriptions={400:'JSON sai cú pháp (INVALID_JSON)',401:'AUTH_REQUIRED hoặc INVALID_CREDENTIALS',403:'EMAIL_UNVERIFIED, FORBIDDEN, CSRF_INVALID hoặc ADMIN_PROTECTED',404:'NOT_FOUND hoặc FILE_UNAVAILABLE; che tài nguyên ngoài quyền',409:'ALREADY_APPLIED, ALREADY_EXISTS, STATUS_CONFLICT, INVALID_TRANSITION, JOB_NOT_ACTIVE, JOB_CLOSED, CV_ARCHIVED, CV_QUOTA_EXCEEDED, REPORT_HANDLED',413:'REQUEST_TOO_LARGE cho JSON >128KiB',422:'INVALID_CODE, CHALLENGE_FAILED, VALIDATION_ERROR, INVALID_PASSWORD, COMPANY_REQUIRED, COMPANY_INCOMPLETE, FILE_REQUIRED, INVALID_PDF, FILE_TOO_LARGE, INVALID_UPLOAD',429:'RATE_LIMITED',500:'INTERNAL_ERROR',503:'CAPTCHA_UNAVAILABLE, MAIL_UNAVAILABLE'};
for(const [code,description]of Object.entries(errorDescriptions))responses[`Error${code}`]={description,content:{'application/json':{schema:ref('Error')}}};
// Body parsing can reject any mutation before routing.
for(const methods of Object.values(paths))for(const [method,op]of Object.entries(methods))if(!['get','head'].includes(method))op.responses['413']={$ref:'#/components/responses/Error413'};
const api={openapi:'3.1.0',info:{title:'API đồ án tuyển dụng theo vị trí',version:'2.0.0',description:'Hợp đồng theo server/src/app.js và domain.js. Không có API CV dành cho admin. Nội dung lỗi backend dùng code; UI dịch theo code, không dịch dữ liệu người dùng.'},servers:[{url:'http://localhost:3000/api/v1'}],paths,components:{securitySchemes:{sessionCookie:{type:'apiKey',in:'cookie',name:'vieclam.sid',description:'HttpOnly, SameSite=Lax, max8h tuyệt đối; Secure khi COOKIE_SECURE=true'}},schemas,responses}};
writeFileSync(fileURLToPath(new URL('./openapi.yaml',import.meta.url)),YAML.stringify(api,{lineWidth:120,aliasDuplicateObjects:false}));
console.log(`Wrote ${Object.values(paths).reduce((n,v)=>n+Object.keys(v).length,0)} operations.`);
