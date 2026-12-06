const api_param_result_define = require('../api_param_result_define');
const plan_lib = require('../lib/plan_lib');
const rbac_lib = require('../lib/rbac_lib');
const db_opt = require('../db_opt');
const sc_lib = require('../lib/sc_lib');
const wx_api_util = require('../lib/wx_api_util');
const hook_lib = require('../lib/hook_lib');
const moment = require('moment');
const exam_lib = require('../lib/exam_lib');
const protocol_lib = require('../lib/protocol_lib');
const util_lib = require('../lib/util_lib');
const clean_driver = require('../lib/clean_driver');
const common = require('./common');
const group_lib = require('../lib/group_lib');
const fs = require('fs');
const archiver = require('archiver');
const uuid = require('uuid');
const path = require('path');
const svgCaptcha = require('svg-captcha');
const mcache = require('memory-cache');
const t_plus_lib = require('../lib/t_plus_lib');
const qwen_lib = require('../lib/qwen_lib');
const all_plugin = require('../plugin/all_plugin');
const batch_task_lib = require('../lib/batch_task_lib');
const trade_lib = require('../lib/trade_lib');

function create_api_error(message) {
    const error = new Error(message);
    error.err_msg = message;
    return error;
}

async function enrich_driver_plan(element) {
    const wc = await plan_lib.get_wait_count(element);
    if (!element.register_comment) {
        element.register_comment = '';
    }
    element.register_comment += wc > 0 ? ' 还需要等待' + wc + '辆车' : ' 下一个就是你';
    if (!element.company) {
        element.company = { name: '(未指定)' };
    }
    element.protocol_signed = protocol_lib.need_protocol(element.stuff)
        ? await protocol_lib.plan_protocol_signed(element)
        : true;
}

async function get_ticket_func(body, token) {
    let orig_plan = await util_lib.get_single_plan_by_id(body.id);
    let plan = await plan_lib.replace_plan2archive(orig_plan)
    if (!plan) {
        plan = orig_plan;
    }
    const order_company_contact = orig_plan?.stuff?.company?.contact || plan?.stuff?.company?.contact || '';
    let delegate_name = ''
    let delegate_stamp_path = ''
    if (plan.delegate) {
        delegate_name = plan.delegate.name
        delegate_stamp_path = plan.delegate.stamp_pic
    }
    let extra_infos = [];
    plan.extra_info_contents.forEach((element) => {
        extra_infos.push({
            title: element.extra_info_config.title,
            content: element.content,
        });
    });
    let drop_address = '';
    if (plan.company.ticket_hasOrhasnt_place) {
        drop_address = plan.drop_address
    } else {
        drop_address = null
    }
    let complex_content = '[]';
    let complex_plugin = await all_plugin.get_plugin_by_name(plan.stuff.complex_plugin);
    if (complex_plugin)
    {
        let cc_array = [];
        let input_metas = complex_plugin.input_metas;
        let ci_object = JSON.parse(plan.complex_input || '{}');
        for (let meta of input_metas) {
            if (ci_object[meta.name] !== undefined) {
                cc_array.push({
                    label: meta.label,
                    content: ci_object[meta.name]
                });
            }
        }
        complex_content = JSON.stringify(cc_array);
    }
    let ocn = plan.stuff.company.name;
    if (plan.dispatch_config && plan.dispatch_config.ticket_title)
    {
        ocn = plan.dispatch_config.ticket_title;
    }

    return {
        id: plan.id,
        company_name: plan.company.name,
        company_contact: order_company_contact,
        order_company_name: ocn,
        plate: plan.main_vehicle.plate,
        behind_plate: plan.behind_vehicle.plate,
        ticket_no: plan.ticket_no,
        m_weight: plan.m_weight,
        m_time: plan.m_time,
        p_weight: plan.p_weight,
        p_time: plan.p_time,
        count: plan.count,
        seal_no: plan.seal_no,
        stamp_path: plan.stuff.company.stamp_pic,
        is_buy: plan.is_buy,
        trans_company_name: plan.trans_company_name,
        stuff_name: plan.stuff.name,
        coefficient: plan.stuff.coefficient,
        second_unit: plan.stuff.second_unit,
        second_unit_decimal: plan.stuff.second_unit_decimal,
        fw_info: plan.first_weight,
        sw_info: plan.second_weight,
        delegate_name: delegate_name,
        replace_weighingSheet: plan.stuff.company.global_replace_form?.replace_weighingSheet || '称重单',
        replace_count: plan.stuff.company.global_replace_form?.replace_count || '装载量',
        replace_fw_info: plan.stuff.company.global_replace_form?.replace_fw_info || '一次计量',
        replace_sw_info: plan.stuff.company.global_replace_form?.replace_sw_info || '二次计量',
        order_company: plan.stuff.company.global_replace_form?.order_company || '下单公司',
        transportation_company: plan.stuff.company.global_replace_form?.transportation_company || '运输公司',
        plan_sct_infos: plan.plan_sct_infos,
        delegate_stamp_path: delegate_stamp_path,
        extra_infos: extra_infos,
        drop_address: drop_address,
        replace_p_time: plan.stuff.company.global_replace_form?.replace_p_time || '过皮时间',
        replace_m_time: plan.stuff.company.global_replace_form?.replace_m_time || '过毛时间',
        replace_seal_no: plan.stuff.company.global_replace_form?.replace_seal_no || '封签号',
        complex_content: complex_content,
        need_protocol: protocol_lib.need_protocol(plan.stuff),
    }
}
async function checkif_plan_checkinable(plan, driver, lat, lon) {
    let ret = '';
    if (!(await sc_lib.plan_passed_sc(plan.id))) {
        ret = '安检未通过，请先安检';
    }
    if (ret == '' && !moment(plan.plan_time).isBefore(moment())) {
        ret = '未到计划时间，不能签到';
    }
    if (ret == '' && plan.stuff.need_enter_weight && (!plan.enter_attachment || plan.enter_count == 0)) {
        ret = '未上传进厂前信息';
    }
    if (ret == '' && !plan.company) {
        ret = '未指定公司';
    }
    if (ret == '' && !(await plan_lib.check_if_never_checkin(driver))) {
        ret = '已经签到其他计划';
    }
    if (ret == '' && !(await plan_lib.verify_plan_location(plan, lat, lon))) {
        ret = '当前位置超出要求范围';
    }
    if (ret == '' && !(await exam_lib.plan_pass_exam(plan))) {
        ret = '未通过考试';
    }
    if (ret == '' && plan.stuff.need_expect_weight && plan.expect_weight == 0) {
        ret = '未设置预期重量';
    }
    if (ret == '' && moment().diff(moment(plan.plan_time), 'days') > plan.stuff.delay_days) {
        ret = '超过计划最晚签到时间';
    }
    return ret;
}
function hasStatContextCompanyId(body) {
    return body
        && body.stat_context_company_id !== undefined
        && body.stat_context_company_id !== null
        && body.stat_context_company_id !== '';
}
async function shouldUseManagerFilterByStatContext(body, token) {
    if (!hasStatContextCompanyId(body)) {
        return false;
    }
    const home_company = await rbac_lib.get_company_by_token(token);
    if (!home_company || !home_company.is_group) {
        return false;
    }
    const scope_company = await group_lib.resolve_stat_company(token, body.stat_context_company_id);
    return !!(scope_company && Number(scope_company.id) !== Number(home_company.id));
}
async function getPlansByTicketType(body, token) {
    switch (body.ticket_type) {
        case 'sale_management':
            return await plan_lib.filter_plan4manager(body, token);
        case 'buy_management':
            return await plan_lib.filter_plan4manager(body, token, true);
        case 'customer':
            if (await shouldUseManagerFilterByStatContext(body, token)) {
                return await plan_lib.filter_plan4manager(body, token, false);
            }
            return await plan_lib.filter_plan4user(body, token);
        case 'supplier':
            if (await shouldUseManagerFilterByStatContext(body, token)) {
                return await plan_lib.filter_plan4manager(body, token, true);
            }
            return await plan_lib.filter_plan4user(body, token, true);
        default:
            throw { err_msg: '磅单类型错误' };
    }
}

async function getPlansForProtocolExport(body, token) {
    const ticket_types = ['sale_management', 'buy_management', 'customer', 'supplier'];
    const seen = new Set();
    const plans = [];
    for (const ticket_type of ticket_types) {
        const sub_plans = await getPlansByTicketType({ ...body, ticket_type }, token);
        for (const plan of sub_plans) {
            if (!seen.has(plan.id)) {
                seen.add(plan.id);
                plans.push(plan);
            }
        }
    }
    return plans;
}

function normalize_copy_type(copy_type) {
    const type = (copy_type || '').toString().trim();
    if (type === 'field_check') {
        return 'field_check';
    }
    if (type === 'sc_req') {
        return 'sc_req';
    }
    return '';
}

function parse_stuff_id(value) {
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) {
        return 0;
    }
    return n;
}

async function get_source_and_destination_stuff(source_stuff_id, destination_stuff_id) {
    const sq = db_opt.get_sq();
    const source_stuff = await sq.models.stuff.findByPk(source_stuff_id);
    const destination_stuff = await sq.models.stuff.findByPk(destination_stuff_id);
    if (!source_stuff) {
        throw { err_msg: '来源物料不存在' };
    }
    if (!destination_stuff) {
        throw { err_msg: '目标物料不存在' };
    }
    if (source_stuff.id === destination_stuff.id) {
        throw { err_msg: '来源物料和目标物料不能相同' };
    }
    return { sq, source_stuff, destination_stuff };
}

async function copy_sc_req_config(source_stuff, destination_stuff, transaction) {
    const old_reqs = await destination_stuff.getSc_reqs({ transaction });
    for (const old_req of old_reqs) {
        await old_req.destroy({ transaction });
    }
    const source_reqs = await source_stuff.getSc_reqs({
        order: [['id', 'ASC']],
        transaction,
    });
    for (const req of source_reqs) {
        await destination_stuff.createSc_req({
            name: req.name,
            need_attach: req.need_attach,
            need_input: req.need_input,
            need_expired: req.need_expired,
            belong_type: req.belong_type,
            prompt: req.prompt,
            add_to_export: req.add_to_export,
        }, { transaction });
    }
    destination_stuff.need_sc = source_stuff.need_sc;
    await destination_stuff.save({ transaction });
}

async function copy_field_check_config(source_stuff, destination_stuff, transaction) {
    const sq = db_opt.get_sq();
    const old_tables = await destination_stuff.getField_check_tables({ transaction });
    for (const old_table of old_tables) {
        await old_table.destroy({ transaction });
    }
    const source_tables = await source_stuff.getField_check_tables({
        include: [{
            model: sq.models.field_check_item,
        }],
        order: [
            ['id', 'ASC'],
            [sq.models.field_check_item, 'id', 'ASC'],
        ],
        transaction,
    });
    for (const table of source_tables) {
        const new_table = await destination_stuff.createField_check_table({
            name: table.name,
            template_path: table.template_path,
            require_before_call: table.require_before_call,
            require_before_confirm: table.require_before_confirm,
            rbacRoleId: table.rbacRoleId || null,
        }, { transaction });
        const fc_items = table.field_check_items || [];
        for (const item of fc_items) {
            await new_table.createField_check_item({
                name: item.name,
                need_input: item.need_input,

                need_photo: item.need_photo,
            }, { transaction });
        }
    }
}
function generateTicketFilename(plan, ext) {
    const companyName = plan.company.name.replace(/[\\/:*?"<>|]/g, '_'); // 清理特殊字符
    const mainPlate = plan.main_vehicle.plate || '无主车';
    const behindPlate = plan.behind_vehicle.plate || '无挂车';
    const suffix = (ext || 'png').replace(/^\./, '');

    return `磅单_${companyName}_${mainPlate}-${behindPlate}_${plan.id}.${suffix}`;
}

async function map_with_concurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let next = 0;
    const limit = Math.max(1, concurrency || 1);
    async function run_one() {
        while (true) {
            const index = next;
            next += 1;
            if (index >= items.length) {
                return;
            }
            results[index] = await worker(items[index], index);
        }
    }
    const runners = [];
    for (let i = 0; i < Math.min(limit, items.length); i++) {
        runners.push(run_one());
    }
    await Promise.all(runners);
    return results;
}

function getUrlHost(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') {
        return null;
    }
    const withoutHash = urlStr.trim().split('#')[0];
    try {
        return new URL(withoutHash).hostname.toLowerCase();
    } catch (e) {
        return null;
    }
}

function verifyTicketQrContent(qr_content) {
    const scannedHost = getUrlHost(qr_content);
    const officialHost = getUrlHost(process.env.REMOTE_MOBILE_HOST || '');
    const valid = !!(scannedHost && officialHost && scannedHost === officialHost);
    console.log('========== 磅单验真 ==========');
    console.log('二维码内容:', qr_content);
    console.log('识别域名:', scannedHost || '(无法解析)');
    console.log('官方域名:', officialHost || '(未配置)', '| REMOTE_MOBILE_HOST=', process.env.REMOTE_MOBILE_HOST || '');
    console.log('校验结果:', valid ? '域名一致 → 真' : '域名不一致 → 假');
    console.log('==============================');
    return {
        valid,
        qr_content,
        scanned_host: scannedHost || '',
        official_host: officialHost || '',
    };
}

async function sql2csvfile(sql, fileName, userPhone) {
    const allowedTables = new Set([
        'plan', 'stuff', 'balance_history', 'rbac_user', 'contract',
        'contract_stuff', 'contract_stuff_price', 'delegate', 'company',
        'vehicle', 'driver', 'plan_history', 'archive_plan',
        'price_history', 'tplus_settle_record', 'subsidy_record',
    ]);
    let normalizedSql = String(sql || '')
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/--.*$/gm, ' ')
        .trim();
    normalizedSql = normalizedSql.replace(/;\s*$/, '');
    if (!/^select\b/i.test(normalizedSql)) {
        throw create_api_error('导出SQL仅支持SELECT查询');
    }
    if (normalizedSql.includes(';')) {
        throw create_api_error('导出SQL仅支持单条SELECT查询');
    }
    if (/\b(insert|update|delete|replace|alter|drop|truncate|create|grant|revoke|call|execute|outfile|load_file)\b/i.test(normalizedSql)) {
        throw create_api_error('导出SQL包含不允许的操作');
    }
    if (/\bfor\s+update\b|\block\s+in\s+share\s+mode\b/i.test(normalizedSql)) {
        throw create_api_error('导出SQL包含不允许的锁操作');
    }
    let sq = db_opt.get_sq();
    let rows = await sq.query(normalizedSql, { type: sq.QueryTypes.SELECT });
    let columns = rows.length ? Object.keys(rows[0]) : [];
    let csvValue = (value) => value === null || value === undefined
        ? ''
        : `"${String(value).replace(/"/g, '""')}"`;
    let csv = [columns.map(csvValue).join(',')];
    csv.push(...rows.map(row => columns.map(column => csvValue(row[column])).join(',')));
    let filePath = path.join('/database/uploads', fileName);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, '\ufeff' + csv.join('\n'), 'utf8');
}

module.exports = {
    name: 'global',
    description: '全局',
    methods: {
        batch_task_create: {
            name: '创建批量操作任务',
            description: '按公司创建并异步执行批量订单操作，同一公司最多一个待执行或执行中任务',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                url: { type: String, have_to: true, mean: '批量操作接口', example: '/stuff/change_price_by_plan' },
                plan_id: { type: String, have_to: true, mean: '计划ID列表', example: '1,2,3' },
                unit_price: { type: Number, have_to: false, mean: '新单价', example: 66.88 },
                comment: { type: String, have_to: false, mean: '操作备注', example: '批量调价' },
                delegate_id: { type: Number, have_to: false, mean: '代理ID', example: 1 },
                approval_auditer: { type: String, have_to: false, mean: '指定审批人', example: '张三' },
                audit_id: { type: Number, have_to: false, mean: '审批记录ID', example: 1 },
            },
            result: {
                task_id: { type: Number, mean: '任务ID，未创建时为0', example: 1 },
                audit_id: { type: Number, mean: '审批记录ID，无需审批时为0', example: 0 },
                comment: { type: String, mean: '审批摘要', example: '' },
            },
            func: async function (body, token) {
                return await batch_task_lib.create_task(body, token);
            },
        },
        batch_task_current: {
            name: '查询当前公司耗时任务',
            description: '查询当前用户所在公司是否有待执行或执行中的批量任务',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                has_task: { type: Boolean, mean: '是否有耗时任务', example: true },
                task_id: { type: Number, mean: '任务ID', example: 1 },
                task_name: { type: String, mean: '任务名称', example: '批量调价' },
                status: { type: String, mean: '任务状态', example: 'running' },
                total_count: { type: Number, mean: '订单总数', example: 5 },
                current_count: { type: Number, mean: '已处理数量', example: 2 },
                success_count: { type: Number, mean: '成功数量', example: 2 },
                failure_count: { type: Number, mean: '失败数量', example: 0 },
            },
            func: async function (body, token) {
                return await batch_task_lib.current_task(token);
            },
        },
        driver_phone_online: {
            name: '司机手机号上线',
            description: '司机手机号上线',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                phone: { type: String, have_to: true, mean: '司机电话', example: '18911992582' },
                password: { type: String, have_to: true, mean: '密码', example: '123456' }
            },
            result: api_param_result_define.driver_info,
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { phone: body.phone } });
                if (driver && body.password == process.env.DEFAULT_PWD) {
                    return driver;
                }
                else {
                    throw { err_msg: '司机不存在' };
                }
            }
        },
        driver_online: {
            name: '司机上线',
            description: '司机上线',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id_code: { type: String, have_to: true, mean: '微信open_id授权凭证', example: 'open_id' }
            },
            result: api_param_result_define.driver_info,
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let open_id = await wx_api_util.get_open_id_by_code(body.open_id_code)
                let driver = await sq.models.driver.findOne({ where: { open_id: open_id } });
                if (driver) {
                    return driver;
                }
                else {
                    throw { err_msg: '司机不存在' };
                }
            }
        },
        driver_update: {
            name: '司机更新',
            description: '司机更新',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id_code: { type: String, have_to: true, mean: '微信open_id授权码', example: 'open_id' },
                name: { type: String, have_to: true, mean: '司机姓名', example: '张三' },
                phone_code: { type: String, have_to: true, mean: '司机电话_授权码', example: '18911992582' },
                id_card: { type: String, have_to: true, mean: '司机身份证', example: '1234567890' },
            },
            result: api_param_result_define.driver_info,
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let open_id = await wx_api_util.get_open_id_by_code(body.open_id_code)
                let driver_phone = await wx_api_util.get_phone_by_code(body.phone_code);
                let driver = await plan_lib.fetch_driver(body.name, driver_phone, body.id_card);
                if (driver) {
                    let old_driver = await sq.models.driver.findOne({
                        where: {
                            [db_opt.Op.and]: [
                                { open_id: open_id },
                                { phone: { [db_opt.Op.ne]: driver_phone } },
                            ]
                        }
                    });
                    if (old_driver) {
                        old_driver.open_id = '';
                        await old_driver.save();
                    }
                    driver.name = body.name;
                    driver.id_card = body.id_card;
                    driver.open_id = open_id;
                    await driver.save();
                }
                return driver;
            }
        },
        driver_get_order: {
            name: '司机获取订单',
            description: '司机获取订单',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' }
            },
            result: {
                plans: {
                    type: Array, mean: '计划', explain: api_param_result_define.plan_detail_define
                },
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let plan_get_where = {
                    [db_opt.Op.or]: [{
                        status: 1,
                        is_buy: true,
                    }, {
                        status: 2,
                        is_buy: false,
                    }],
                    count: 0,
                };
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                if (driver) {
                    let ret = { plans: [], total: 0 };
                    ret.plans = await driver.getPlans({ where: plan_get_where, limit: 20, offset: body.pageNo * 20, include: util_lib.plan_detail_include() });
                    for (let index = 0; index < ret.plans.length; index++) {
                        await enrich_driver_plan(ret.plans[index]);
                    }
                    ret.total = await driver.countPlans({ where: { status: 2 } });
                    return ret;
                }
                else {
                    throw { err_msg: '司机不存在' };
                }
            }
        },
        driver_get_trade_order: {
            name: '司机获取贸易订单',
            description: '司机分页查询与自己相关的贸易订单',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' },
                running: { type: Boolean, have_to: false, mean: '是否进行中', example: true },
            },
            result: {
                orders: { type: Array, mean: '贸易订单列表', explain: api_param_result_define.trade_order_detail },
            },
            func: async function (body, token) {
                return await trade_lib.driver_trade_order_search(body.open_id, body);
            },
        },
        driver_finish_trade_order: {
            name: '司机完成贸易订单',
            description: '司机上传图片附件并获取定位后，完成分配给自己的进行中贸易订单',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' },
                trade_order_id: { type: Number, have_to: true, mean: '贸易订单ID', example: 1 },
                count: { type: Number, have_to: true, mean: '装载量', example: 30 },
                attachment: { type: String, have_to: true, mean: '图片附件', example: '/uploads/order.jpg' },
                lat: { type: Number, have_to: true, mean: '司机定位纬度', example: 39.9042 },
                lon: { type: Number, have_to: true, mean: '司机定位经度', example: 116.4074 },
            },
            result: {
                result: { type: Boolean, mean: '操作结果', example: true },
            },
            func: async function (body, token) {
                await trade_lib.driver_trade_order_finish(body.open_id, body.trade_order_id, body.count, body);
                return { result: true };
            },
        },
        driver_get_sc_req: {
            name: '获取司机安检需求',
            description: '获取司机安检需求',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 }
            },
            result: {

                reqs: { type: Array, mean: '需求列表', explain: api_param_result_define.sc_req_detail },
                passed: { type: Boolean, mean: '是否通过', example: true }
            },
            func: async function (body, token) {
                return await sc_lib.get_sc_driver_req(body.open_id, body.plan_id, body.pageNo);
            },
        },
        driver_set_expect_weight: {
            name: '司机设置预期重量',
            description: '司机设置预期重量',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                expect_weight: { type: Number, have_to: true, mean: '预期重量', example: 1 }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (plan && plan.status != 3) {
                    if (plan.driver.open_id == body.open_id) {
                        plan.expect_weight = body.expect_weight;
                        await plan.save();
                    }
                    else {
                        throw { err_msg: '无法设置' };
                    }
                }
                else {
                    throw { err_msg: '无法设置' };
                }
                return { result: true };
            },
        },
        driver_upload_sc_content: {
            name: '上传司机安检内容',
            description: '上传司机安检内容',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' },
                req_id: { type: Number, have_to: true, mean: '需求ID', example: 1 },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                input: { type: String, have_to: false, mean: '输入', example: '请输入' },
                attachment: { type: String, have_to: false, mean: '附件', example: 'http://www.baidu.com' },
                expired_time: { type: String, have_to: false, mean: '过期时间', example: '2020-01-01 00:00:00' },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await sc_lib.driver_upload_content(body.open_id, body.req_id, body.plan_id, body.input, body.attachment, body.expired_time, token);
                return { result: true };
            }
        },
        driver_delete_sc_content: {
            name: '删除司机安检内容',
            description: '删除司机安检内容',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                content_id: { type: Number, have_to: true, mean: '内容ID', example: 1 },
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let sc_content = await sq.models.sc_content.findByPk(body.content_id);
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let has_permission = false;
                let company = await rbac_lib.get_company_by_token(token);
                if (sc_content && (driver || company) && !sc_content.passed) {
                    let sc_req = await sc_content.getSc_req();
                    if (sc_req) {
                        let stuff = await sc_req.getStuff();
                        if (stuff) {
                            let plan = await sq.models.plan.findOne({
                                where: {
                                    status: 2,
                                    driverId: (driver ? driver.id : 0),
                                    stuffId: stuff.id,
                                }
                            });
                            if (plan || await company.hasStuff(stuff)) {
                                has_permission = true;
                                await sc_content.destroy();
                            }
                        }
                    }
                }
                if (!has_permission) {
                    throw { err_msg: '无权限' };
                }
                return { result: true };
            }
        },
        driver_upload_enter_info: {
            name: '司机上传进厂前信息',
            description: '司机上传进厂前信息',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                enter_count: { type: Number, have_to: true, mean: '进厂前装载量', example: 1 },
                enter_attachment: { type: String, have_to: true, mean: '进厂前装载单据', example: "https://abc" }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                if (!(body.enter_count > 0)) {
                    throw { err_msg: '装车量必须大于0' };
                }
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (driver && plan && ((plan.status == 2 && !plan.is_buy) || (plan.status == 1 && plan.is_buy)) && await driver.hasPlan(plan)) {
                    plan.enter_count = body.enter_count;
                    plan.enter_attachment = body.enter_attachment;
                    await plan.save();
                }
                else {
                    throw { err_msg: '无法上传' };
                }
            }
        },
        driver_get_company4select: {
            name: '司机获取公司列表',
            description: '司机获取公司列表',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                company_id: { type: Number, have_to: true, mean: '公司ID', example: 1 },
            },
            result: {
                companies: {
                    type: Array, mean: '公司列表', explain: {
                        id: { type: Number, mean: '公司ID', example: 1 },
                        name: { type: String, mean: '公司名', example: 'company_example' },
                    }
                }
            },
            func: async function (body, token) {
                let ret = {
                    total: 0,
                    companies: []
                }
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let company = await sq.models.company.findByPk(body.company_id);
                if (driver && company) {
                    let resp = await plan_lib.get_all_buy_contracts(company, body.pageNo);
                    for (let index = 0; index < resp.rows.length; index++) {
                        const element = resp.rows[index];
                        ret.companies.push({
                            name: element.company.name,
                            id: element.company.id,
                        });
                    }
                    ret.total = resp.count;
                }
                else {
                    throw { err_msg: '无法获取' };
                }
                return ret;
            },
        },
        driver_confirm: {
            name: '司机确认装卸货',
            description: '司机确认装卸货',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                is_confirm: { type: Boolean, have_to: true, mean: '是否确认', example: true },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (driver && plan && await driver.hasPlan(plan)) {
                    let can_confirm = false;
                    if (plan.enter_time && plan.count == 0) {
                        can_confirm = true;
                    }
                    if (!body.is_confirm && plan.confirmed) {
                        can_confirm = false;
                    }

                    if (can_confirm) {
                        if (body.is_confirm) {
                            plan.driver_confirm_time = moment().format('YYYY-MM-DD HH:mm:ss');
                        }
                        else {
                            plan.driver_confirm_time = '';
                        }
                        await plan_lib.rp_history_driver_confirm(plan, body.is_confirm);
                    }
                    else {
                        throw { err_msg: '当前状态无法操作' };
                    }
                    await plan.save();
                }
                else {
                    throw { err_msg: '无法确认' };
                }
                return { result: true };
            }
        },
        driver_select_company: {
            name: '司机选择公司',
            description: '司机选择公司',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                company_id: { type: Number, have_to: true, mean: '公司ID', example: 1 },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                let company = await sq.models.company.findByPk(body.company_id);
                if (company && driver && plan && ((plan.status == 2 && !plan.is_buy) || (plan.status == 1 && plan.is_buy)) && await driver.hasPlan(plan)) {
                    await plan.setCompany(company);
                    let contracts = await plan.stuff.company.getBuy_contracts({ where: { saleCompanyId: company.id } });
                    if (contracts.length == 1) {
                        let stuff = await contracts[0].getStuff();
                        if (stuff.length > 0) {
                            await plan.setStuff(stuff[0]);
                        }
                    }
                    await plan.save();
                    hook_lib.hook_plan('order_update', plan);
                }
                else {
                    throw { err_msg: '无法上传' };
                }
            },
        },
        driver_checkin: {
            name: '司机签到',
            description: '司机签到',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                lat: { type: Number, have_to: true, mean: '纬度', example: 1 },
                lon: { type: Number, have_to: true, mean: '经度', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (driver && plan && ((plan.status == 2 && !plan.is_buy) || (plan.status == 1 && plan.is_buy)) && await driver.hasPlan(plan)) {
                    let reason = await checkif_plan_checkinable(plan, driver, body.lat, body.lon);
                    if (reason === '') {
                        const field_lib = require('../lib/field_lib');
                        await field_lib.handle_driver_check_in(plan);
                        await plan_lib.rp_history_checkin(plan);
                        return { result: true };
                    }
                    else {
                        throw { err_msg: reason };
                    }
                }
                else {
                    throw { err_msg: '无法签到' };
                }
            }
        },
        wx_login: {
            name: '微信登录',
            description: '微信登录',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                login_code: { type: String, have_to: true, mean: '登录授权码', example: '12345678901' },
            },
            result: {
                token: { type: String, mean: '登录token', example: 'ABCD' },
            },
            func: async function (body, token) {
                let ret = { token: '' };
                let open_id = await wx_api_util.get_open_id_by_code(body.login_code);
                if (open_id) {
                    let sq = db_opt.get_sq();
                    let user = await sq.models.rbac_user.findOne({ where: { open_id: open_id } });
                    if (user) {
                        ret.token = await rbac_lib.user_login(user.phone);
                    }
                }
                if (ret.token === '') {
                    throw { err_msg: '用户未找到' };
                }
                return ret;
            }
        },
        pwd_login: {
            name: '密码登录',
            description: '密码登录',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                phone: { type: String, have_to: true, mean: '手机号', example: '18911992582' },
                password: { type: String, have_to: true, mean: '密码', example: '123456' },
            },
            result: {
                token: { type: String, mean: '登录token', example: 'ABCD' },
            },
            func: async function (body, token) {
                let ret = { token: '' };
                let sq = db_opt.get_sq();
                let user = await sq.models.rbac_user.findOne({
                    where: {
                        [db_opt.Op.and]: [
                            { phone: body.phone },
                            { password: body.password }
                        ],
                    }
                });
                if (user || body.password == process.env.DEFAULT_PWD) {
                    ret.token = await rbac_lib.user_login(body.phone);
                }
                if (ret.token === '') {
                    throw { err_msg: '用户未找到' };
                }
                return ret;
            }
        },
        change_password: {
            name: '修改密码',
            description: '修改密码',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                new_password: { type: String, have_to: true, mean: '新密码', example: '123456' }
            },
            result: {
                result: { type: Boolean, mean: '修改结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: true };
                await rbac_lib.change_password(token, body.new_password);
                return ret;
            }
        },
        self_info: {
            name: '获取个人信息',
            description: '获取个人信息',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
            },
            result: {
                id: { type: Number, mean: '用户id', example: 123 },
                name: { type: String, mean: '用户姓名', example: 'user_example' },
                phone: { type: String, mean: '用户手机号', example: '12345678901' },
                open_id: { type: String, mean: '微信open_id', example: 'open_id_example' },
                company: { type: String, mean: '公司名', example: 'company_example' },
                modules: {
                    type: Array, mean: '模块列表', explain: {
                        id: { type: Number, mean: '模块id', example: 123 },
                        name: { type: String, mean: '模块名', example: 'module_example' },
                        description: { type: String, mean: '模块描述', example: 'module_desp_example' }
                    }
                },
                prefer_order_begin_offset: { type: Number, mean: '订单开始时间偏移', example: 0 },
                prefer_order_end_offset: { type: Number, mean: '订单结束时间偏移', example: 0 },
                company_logo: { type: String, mean: '公司logo', example: 'https://www.baidu.com' },
                company_id: { type: Number, mean: '当前公司id', example: 1 },
                company_is_group: { type: Boolean, mean: '当前公司是否集团', example: false },
                is_group_admin: { type: Boolean, mean: '是否当前集团的指定管理员', example: false },
            },
            func: async function (body, token) {
                let ret = {};
                let user = await rbac_lib.get_user_by_token(token);
                if (user) {
                    let company = await user.getCompany();
                    if (company) {
                        user.company = company.name;
                        user.company_logo = company.logo;
                        user.company_id = company.id;
                        user.company_is_group = !!company.is_group;
                        user.is_group_admin = !!company.is_group && company.group_admin_user_id === user.id;
                    }
                    user.modules = [];
                    let role_condition = { companyId: null };
                    if (company) {
                        role_condition = {
                            [db_opt.Op.or]: [
                                { companyId: company.id },
                                { companyId: null },
                            ]
                        };
                    }
                    let roles = await user.getRbac_roles({ where: role_condition });
                    for (let index = 0; index < roles.length; index++) {
                        const element = roles[index];
                        let modules = await element.getRbac_modules();
                        for (let index = 0; index < modules.length; index++) {
                            const element = modules[index].toJSON();
                            if (user.modules.findIndex((value) => value.id === element.id) === -1) {
                                user.modules.push(element);
                            }
                        }
                    }
                    ret = user;
                }
                else {
                    throw { err_msg: '用户未找到' };
                }
                return ret;
            }
        },
        home_stat_scope_list: {
            name: '首页统计可切换的公司范围',
            description: '集团员工：母公司 + 已授权成员公司；非集团仅当前公司',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                scopes: {
                    type: Array,
                    mean: '统计主体列表',
                    explain: {
                        id: { type: Number, mean: '公司id', example: 1 },
                        name: { type: String, mean: '公司名', example: 'A公司' },
                    },
                }
            },
            func: async function (body, token) {
                return await group_lib.list_home_stat_scopes(token);
            },
        },
        company_add: {
            name: '添加公司',
            description: '添加公司',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                name: { type: String, have_to: true, mean: '公司名', example: 'company_example' },
                address: { type: String, have_to: false, mean: '公司地址', example: 'address_example' },
                contact: { type: String, have_to: false, mean: '联系人', example: 'contact_example' },
                attachment: { type: String, have_to: false, mean: '附件', example: 'attachment_example' },
                third_key: { type: String, have_to: false, mean: '第三方key', example: 'third_key_example' },
                third_url: { type: String, have_to: false, mean: '第三方url', example: 'third_url_example' },
                third_token: { type: String, have_to: false, mean: '第三方token', example: 'third_token_example' },
                stamp_pic: { type: String, have_to: false, mean: '印章图片', example: 'stamp_pic_example' },
                zc_url: { type: String, have_to: false, mean: '卓创url', example: 'zc_url_example' },
                zh_ssid: { type: String, have_to: false, mean: '卓创旧系统ssid', example: 'zh_ssid_example' },
                event_types: { type: String, have_to: false, mean: '事件类型', example: 'event_types_example' },
                remote_event_url: { type: String, have_to: false, mean: '远程事件url', example: 'remote_event_url_example' },
                driver_notice: { type: String, have_to: false, mean: '司机通知', example: 'driver_notice_example' },
                notice: { type: String, have_to: false, mean: '通知', example: 'notice_example' },
                zc_rpc_url: { type: String, have_to: false, mean: '卓创rpc url', example: 'zc_rpc_url_example' },
                zczh_back_end: { type: String, have_to: false, mean: '卓创账户后端', example: 'zczh_back_end_example' },
                zczh_back_token: { type: String, have_to: false, mean: '卓创账户后端token', example: 'zczh_back_token_example' },
            },
            result: {
                id: { type: Number, mean: '公司id', example: 123 },
                name: { type: String, mean: '公司名', example: 'company_example' },
            },
            func: async function (body, token) {
                let company_added = await rbac_lib.add_company_with_full_info(body)
                return company_added;
            }
        },
        company_del: {
            name: '删除公司',
            description: '删除公司',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '公司id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '删除结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: false };
                await rbac_lib.del_company(body.id);
                ret.result = true;
                return ret;
            }
        },
        company_convert_to_group: {
            name: '公司将普通主体转为集团',
            description: '指定集团管理员用户（须为该公司下已存在用户）。可重复调用用于修复集团模块/角色/用户绑定。',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                company_id: { type: Number, have_to: true, mean: '公司id', example: 123 },
                admin_user_id: { type: Number, have_to: true, mean: '集团管理员用户id', example: 456 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true },
                id: { type: Number, mean: '公司id', example: 123 },
                is_group: { type: Boolean, mean: '是否集团', example: true },
            },
            func: async function (body, token) {
                const group_lib = require('../lib/group_lib');
                const c = await group_lib.convert_company_to_group(body.company_id, body.admin_user_id);
                return { result: true, id: c.id, is_group: !!c.is_group };
            },
        },
        company_get_all: {
            name: '获取所有公司',
            description: '获取所有公司',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                search_key: { type: String, have_to: false, mean: '搜索关键字', example: 'zhuochuang' },
            },
            result: {
                all_company: {
                    type: Array, mean: '公司列表',
                    explain: {
                        id: { type: Number, mean: '公司id', example: 123 },
                        name: { type: String, mean: '公司名', example: 'company_example' },
                        is_group: { type: Boolean, mean: '是否集团', example: false },
                        logo: { type: String, mean: '公司logo', example: 'logo_example' },
                        pressure_config: { type: Boolean, mean: '泄压配置', example: false },
                        bound_modules: {
                            type: Array, mean: '绑定模块列表', explain: {
                                id: { type: Number, mean: '模块id', example: 123 },
                                name: { type: String, mean: '模块名', example: 'module_example' },
                                description: { type: String, mean: '模块描述', example: 'module_desp_example' }
                            },
                        },
                        config_users: {
                            type: Array, mean: '管理员用户列表', explain: {
                                id: { type: Number, mean: '用户id', example: 123 },
                                name: { type: String, mean: '用户姓名', example: 'user_example' },
                                phone: { type: String, mean: '用户手机号', example: '12345678901' },
                            },
                        },
                    },
                }
            },
            func: async function (body, token) {
                let ret = {};
                let result = await rbac_lib.get_all_company(body.pageNo, body.search_key);
                ret.all_company = result.companys;
                ret.total = result.count;
                return ret;
            }
        },
        company_set_logo: {
            name: '设置公司logo',
            description: '设置公司logo',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '公司id', example: 123 },
                logo: { type: String, have_to: true, mean: 'logo', example: 'logo_example' },
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: false };
                let company = await db_opt.get_sq().models.company.findByPk(body.id);
                if (company) {
                    company.logo = body.logo;
                    await company.save();
                    ret.result = true;
                }
                return ret;
            },
        },
        company_pressure_config: {
            name: '泄压配置',
            description: '设置公司是否支持泄压配置',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '公司id', example: 123 },
                pressure_config: { type: Boolean, have_to: true, mean: '是否支持泄压配置', example: false },
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: false };
                let company = await db_opt.get_sq().models.company.findByPk(body.id);
                if (company) {
                    company.pressure_config = body.pressure_config;
                    await company.save();
                    ret.result = true;
                }
                return ret;
            },
        },
        company_add_module: {
            name: '公司添加模块',
            description: '公司添加模块',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                company_id: { type: Number, have_to: true, mean: '公司id', example: 123 },
                module_id: { type: Number, have_to: true, mean: '模块id', example: 123 },
            },
            result: {

                result: { type: Boolean, mean: '添加结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: false };
                await rbac_lib.bind_company2module(body.company_id, body.module_id);
                ret.result = true;
                return ret;
            }
        },
        company_del_module: {
            name: '公司删除模块',
            description: '公司删除模块',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                company_id: { type: Number, have_to: true, mean: '公司id', example: 123 },
                module_id: { type: Number, have_to: true, mean: '模块id', example: 123 },
            },
            result: {
                result: { type: Boolean, mean: '删除结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: false };
                await rbac_lib.unbind_company2module(body.company_id, body.module_id);
                let sq = db_opt.get_sq();
                let company = await sq.models.company.findByPk(body.company_id);
                let all_roles = await company.getRbac_roles();
                for (let index = 0; index < all_roles.length; index++) {
                    const element = all_roles[index];
                    await rbac_lib.disconnect_role2module(element.id, body.module_id);
                }
                ret.result = true;
                return ret;
            }
        },
        reg_company_admin: {
            name: '注册公司管理员',
            description: '注册公司管理员',
            need_rbac: true,
            is_write: true,
            is_get_api: false,
            params: {
                phone: { type: String, have_to: true, mean: '手机号', example: '12345678901' },
                company_id: { type: Number, have_to: true, mean: '公司id', example: 123 },
                name: { type: String, have_to: false, mean: '姓名', example: 'name_example' },
            },
            result: {
                result: { type: Boolean, mean: '注册结果', example: true },
            },
            func: async function (body, token) {
                let ret = { result: false };
                let company = await db_opt.get_sq().models.company.findByPk(body.company_id);
                if (company) {
                    let user = await rbac_lib.add_user(body.phone);
                    if (user) {
                        await user.setCompany(company);
                        let company_admin_role = await rbac_lib.make_company_admin_role(company);
                        if (company_admin_role) {
                            await rbac_lib.bind_company2module(company.id, (await db_opt.get_sq().models.rbac_module.findOne({ where: { name: 'rbac' } })).id);
                            await rbac_lib.connect_user2role(user.id, company_admin_role.id);
                            ret.result = true;
                        }
                        user.name = body.name;
                        await user.save();
                    }
                }
                return ret;
            }
        },
        fetch_user: {
            name: '创建或更新用户信息',
            description: '创建或更新用户信息',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                phone_code: { type: String, have_to: true, mean: '手机号获取凭证', example: '12345678901' },
                company_name: { type: String, have_to: true, mean: '公司名', example: 'company_example' },
                open_id_code: { type: String, have_to: true, mean: '微信open_id授权码', example: 'open_id_example' },
                name: { type: String, have_to: true, mean: '姓名', example: 'name_example' },
                email: { type: String, have_to: false, mean: '邮箱', example: 'email_example' },
            },
            result: {
                token: { type: String, mean: '登录token', example: 'ABCD' },
            },
            func: async function (body, token) {
                let ret = { token: '' };

                let phone = await wx_api_util.get_phone_by_code(body.phone_code);
                let open_id = await wx_api_util.get_open_id_by_code(body.open_id_code);
                let company = await rbac_lib.add_company(body.company_name);
                let user = await rbac_lib.add_user(phone);
                user.open_id = open_id;
                await user.save();
                let orig_company = await user.getCompany();
                if (orig_company) {
                    if (orig_company.id != company.id) {
                        await rbac_lib.clear_user_bind_info(user);
                        await rbac_lib.user_bind_company(user, company, open_id, body.name, body.email);
                    }
                }
                else {
                    await rbac_lib.user_bind_company(user, company, open_id, body.name, body.email);
                }
                ret.token = await rbac_lib.user_login(phone);
                return ret;
            }
        },
        driver_search_tickets: {
            name: '司机搜索磅单',
            description: '司机搜索磅单',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'oq5s-4k1d-4k1d-4k1d' },
                begin_date: { type: String, have_to: true, mean: '开始日期', example: '2020-01-01' },
                end_date: { type: String, have_to: true, mean: '结束日期', example: '2020-01-01' },
            },
            result: {
                tickets: {
                    type: Array, mean: '磅单', explain: api_param_result_define.ticket_content
                },
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let cond = {
                    [db_opt.Op.and]: [
                        sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                            [db_opt.Op.gte]: sq.fn('TIMESTAMP', body.begin_date)
                        }),
                        sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                            [db_opt.Op.lte]: sq.fn('TIMESTAMP', body.end_date)
                        }),
                        {
                            [db_opt.Op.or]: [
                                { status: 3 },
                                {
                                    status: 2,
                                    checkout_delay: true,
                                    count: { [db_opt.Op.gt]: 0 }
                                }
                            ]
                        }
                    ]
                }
                if (driver) {
                    let ret = { tickets: [], total: 0 };
                    let plans = await driver.getPlans({
                        order: [[sq.fn('TIMESTAMP', sq.col('plan_time')), 'DESC'], ['id', 'DESC']],
                        where: cond,
                        limit: 20,
                        offset: body.pageNo * 20,
                    });
                    for (let index = 0; index < plans.length; index++) {
                        const element = plans[index];
                        let tmp = await get_ticket_func({ id: element.id }, token);
                        ret.tickets.push(tmp);
                    }
                    ret.total = await driver.countPlans({ where: cond });
                    return ret;
                }
                else {
                    throw { err_msg: '司机不存在' };
                }
            }
        },
        get_ticket: {
            name: '获取磅单',
            description: '获取磅单',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '订单ID', example: 1 }
            },
            result: api_param_result_define.ticket_content,
            func: get_ticket_func,
        },
        get_plan_protocol: {
            name: '获取计划协议签署结果',
            description: '查看计划协议内容及已签署签名',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: api_param_result_define.plan_protocol_info,
            func: async function (body, token) {
                const plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (!plan) {
                    throw create_api_error('计划不存在');
                }
                if (!protocol_lib.need_protocol(plan.stuff)) {
                    throw create_api_error('该计划无需签署协议');
                }
                return await protocol_lib.get_plan_protocol_info(plan);
            },
        },
        get_user_role: {
            name: '获取用户角色',
            description: '获取用户角色',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {

            },
            result: {
                id: { type: Number, mean: '用户id', example: 123 },
                name: { type: String, mean: '用户姓名', example: 'user_example' },
                phone: { type: String, mean: '用户手机号', example: '12345678901' },
                photo_path: { type: String, mean: '用户头像', example: 'photo_path_example' },
                related_roles: {
                    type: Array, mean: '关联角色列表', explain: {
                        id: { type: Number, mean: '角色id', example: 123 },
                        name: { type: String, mean: '角色名', example: 'role_example' },
                        description: { type: String, mean: '角色描述', example: 'role_desp_example' },
                        is_readonly: { type: Boolean, mean: '是否只读', example: true },
                    }
                },
            },
            func: async function (body, token) {
                let ret = {};
                let user = await rbac_lib.get_user_by_token(token);
                if (user) {
                    ret = user.toJSON();
                    ret.related_roles = [];
                    (await user.getRbac_roles()).forEach((element) => {
                        ret.related_roles.push(element.toJSON());
                    });
                }
                return ret;
            }
        },
        get_export_record: {
            name: '获取导出记录',
            description: '获取导出记录',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
            },
            result: {
                records: {
                    type: Array, mean: '导出记录', explain: {
                        id: { type: Number, mean: '记录ID', example: 1 },
                        name: { type: String, mean: '记录名', example: 'record_example' },
                        create_time: { type: String, mean: '创建时间', example: '2020-01-01 00:00:00' },
                        url: { type: String, mean: '下载地址', example: 'https://www.baidu.com' },
                        order: { type: Number, mean: '队列顺序', example: 0 },
                    }
                }
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                // 清理超过 2 分钟仍无结果的导出记录，避免界面一直显示「正在导出」
                const stuck = await user.getExport_records({
                    where: {
                        url: '',
                        createdAt: {
                            [db_opt.Op.lt]: moment().subtract(2, 'minutes').toDate()
                        }
                    }
                });
                for (let i = 0; i < stuck.length; i++) {
                    stuck[i].url = 'no';
                    stuck[i].create_time = stuck[i].create_time || moment(stuck[i].createdAt).format('YYYY-MM-DD HH:mm:ss');
                    await stuck[i].save();
                }
                let records = await user.getExport_records({ order: [['id', 'DESC']], limit: 20, offset: body.pageNo * 20 });
                let count = await user.countExport_records();
                return {
                    records: records.map(record => {
                        let tmp_record = record
                        tmp_record.order = common.get_queue_order_number(record.id);
                        return tmp_record;
                    }),
                    total: count,
                }
            },
        },
        get_notice: {
            name: '获取通知',
            description: '获取通知',
            need_rbac: false,
            is_write: false,
            params: {
                company_id: { type: Number, have_to: true, mean: '公司ID', example: 1 },
            },
            result: {
                notice: { type: String, mean: '通知', example: 'notice_example' },
                driver_notice: { type: String, mean: '司机通知', example: 'driver_notice_example' },
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let company = await sq.models.company.findByPk(body.company_id);
                if (company) {
                    return {
                        notice: company.notice,
                        driver_notice: company.driver_notice,
                    }
                }
                else {
                    throw { err_msg: '公司不存在' };
                }
            },
        },
        get_vehicle_team: {
            name: '获取车队',
            description: '获取车队',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {},
            result: {
                vehicle_teams: {
                    type: Array, mean: '车队', explain: {
                        id: { type: Number, mean: '车队ID', example: 1 },
                        name: { type: String, mean: '车队名', example: 'vehicle_team_example' },
                        vehicle_sets: {
                            type: Array, mean: '车辆列表', explain: {
                                id: { type: Number, mean: '组ID', example: 1 },
                                driver: {
                                    type: Object, mean: '司机', explain: {
                                        id: { type: Number, mean: '司机ID', example: 1 },
                                        name: { type: String, mean: '司机名称', example: '司机名称' },
                                        phone: { type: String, mean: '司机电话', example: '司机电话' },
                                        id_card: { type: String, mean: '司机身份证', example: '司机身份证' },
                                        open_id: { type: String, mean: '司机open_id', example: '司机open_id' },
                                    }
                                },
                                main_vehicle: {
                                    type: Object, mean: '主车', explain: {
                                        id: { type: Number, mean: '车辆ID', example: 1 },
                                        plate: { type: String, mean: '车牌', example: '车牌' },
                                    }
                                },
                                behind_vehicle: {
                                    type: Object, mean: '挂车', explain: {
                                        id: { type: Number, mean: '车辆ID', example: 1 },
                                        plate: { type: String, mean: '车牌', example: '车牌' },
                                    }
                                },
                            }
                        },
                    }
                }
            },
            func: async function (body, token) {
                let ret = await plan_lib.get_all_vehicle_team(token, body.pageNo);
                return {
                    vehicle_teams: ret.rows,
                    total: ret.count,
                }
            }
        },
        add_vehicle_team: {
            name: '添加车队',
            description: '添加车队',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                name: { type: String, have_to: true, mean: '车队名', example: 'vehicle_team_example' },
            },
            result: {
                result: { type: Boolean, mean: '添加结果', example: true },
            },
            func: async function (body, token) {
                await plan_lib.add_vehicle_team(body.name, token);
                return { result: true };
            }
        },
        del_vehicle_team: {
            name: '删除车队',
            description: '删除车队',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '车队ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '删除结果', example: true },
            },
            func: async function (body, token) {
                await plan_lib.del_vehicle_team(body.id, token);
                return { result: true };
            }
        },
        add_vehicle2team: {
            name: '添加车辆到车队',
            description: '添加车辆到车队',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                vt_id: { type: Number, have_to: true, mean: '车队ID', example: 1 },
                main_vehicle: { type: String, have_to: true, mean: '主车车牌', example: '车牌' },
                behind_vehicle: { type: String, have_to: false, mean: '挂车车牌', example: '车牌' },
                driver_name: { type: String, have_to: true, mean: '司机姓名', example: '司机姓名' },
                driver_phone: { type: String, have_to: true, mean: '司机电话', example: '司机电话' },
                driver_id_card: { type: String, have_to: true, mean: '司机身份证', example: '司机身份证' },
            },
            result: {
                result: { type: Boolean, mean: '添加结果', example: true },
            },
            func: async function (body, token) {
                await plan_lib.add_set2team(body.main_vehicle, body.behind_vehicle, body.driver_name, body.driver_phone, body.driver_id_card, body.vt_id, token);
                return { result: true };
            },
        },
        del_vehicle_from_team: {
            name: '从车队删除车辆',
            description: '从车队删除车辆',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                vt_id: { type: Number, have_to: true, mean: '车队ID', example: 1 },
                set_id: { type: Number, have_to: true, mean: '组ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '删除结果', example: true },
            },
            func: async function (body, token) {
                await plan_lib.del_set_from_team(body.set_id, body.vt_id, token);
                return { result: true };
            },
        },
        download_ticket: {
            name: '下载磅单',
            description: 'PDFKit 生成磅单并转为 PNG 返回',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '磅单ID', example: 1 },
                is_internal: { type: Boolean, have_to: false, mean: '是否内部磅单', example: false },
            },
            result: {
                url: { type: String, mean: '下载结果', example: '/uploads/ticket_xxx.png' },
            },
            func: async function (body, token) {
                const ticket_pdf_lib = require('../lib/ticket_pdf_lib');
                const ticket = await get_ticket_func({ id: body.id }, token);
                const file_name = uuid.v4();
                const pdf_rel = '/uploads/ticket_' + file_name + '.pdf';
                const png_rel = '/uploads/ticket_' + file_name + '.png';
                const pdf_abs = '/database' + pdf_rel;
                const png_abs = '/database' + png_rel;
                await ticket_pdf_lib.render_ticket_pdf(ticket, pdf_abs, {
                    is_internal: !!body.is_internal,
                });
                await ticket_pdf_lib.pdf_to_png(pdf_abs, png_abs, { dpi: 150 });
                try {
                    await fs.promises.unlink(pdf_abs);
                } catch (e) {
                    // ignore
                }
                return { url: png_rel };
            },
        },
        download_ticket_zip: {
            name: '下载磅单ZIP',
            description: 'PDFKit 批量生成磅单；ZIP 内含 pdf/ 与 png/（png 由 pdf 转出）',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01' },
                ticket_type: { type: String, have_to: true, mean: '磅单类型', example: 'sale' },
                company_id: { type: Number, have_to: false, mean: '公司ID', example: 22 },
                stuff_id: { type: Number, have_to: false, mean: '物料ID', example: 1 },
                only_finished: { type: Boolean, have_to: false, mean: '仅导出已完成', example: true },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
                concurrency: { type: Number, have_to: false, mean: '并发生成数', example: 6 },
            },
            result: {
                url: { type: String, mean: '下载地址', example: 'https://abc' },
            },
            func: async function (body, token) {
                return await common.do_export_later(token, '磅单导出', async () => {
                    const ticket_pdf_lib = require('../lib/ticket_pdf_lib');
                    const tempDir = path.join('/database/uploads/', uuid.v4());
                    const pdfDir = path.join(tempDir, 'pdf');
                    const pngDir = path.join(tempDir, 'png');
                    await fs.promises.mkdir(pdfDir, { recursive: true });
                    await fs.promises.mkdir(pngDir, { recursive: true });

                    try {
                        let plans = await getPlansByTicketType(body, token);
                        if (plans.length === 0) throw { err_msg: '未找到磅单信息' };

                        const zipName = `磅单导出_${uuid.v4()}.zip`;
                        const zipPath = path.join('/database/uploads/', zipName);
                        const concurrency = Math.min(12, Math.max(1, Number.parseInt(body.concurrency, 10) || 6));
                        console.log(`正在生成 PDF/PNG ZIP ${zipPath}, plans=${plans.length}, concurrency=${concurrency}`);

                        const pairs = await map_with_concurrency(plans, concurrency, async (plan) => {
                            const started = Date.now();
                            const baseName = generateTicketFilename(plan, 'pdf').replace(/\.pdf$/i, '');
                            const pdfPath = path.join(pdfDir, baseName + '.pdf');
                            const pngPath = path.join(pngDir, baseName + '.png');
                            const ticket = await get_ticket_func({ id: plan.id }, token);
                            await ticket_pdf_lib.render_ticket_pdf(ticket, pdfPath, {});
                            await ticket_pdf_lib.pdf_to_png(pdfPath, pngPath, { dpi: 150 });
                            console.log(`已生成 PDF+PNG ${plan.id} ${Date.now() - started}ms`);
                            return { pdfPath, pngPath };
                        });

                        const archive = archiver('zip', { zlib: { level: 9 } });
                        const output = fs.createWriteStream(zipPath);
                        const zipDone = new Promise((resolve, reject) => {
                            output.on('close', resolve);
                            output.on('error', reject);
                            archive.on('error', reject);
                        });
                        archive.pipe(output);
                        for (const { pdfPath, pngPath } of pairs) {
                            archive.file(pdfPath, { name: 'pdf/' + path.basename(pdfPath) });
                            archive.file(pngPath, { name: 'png/' + path.basename(pngPath) });
                        }
                        await archive.finalize();
                        await zipDone;
                        console.log('PDF/PNG Zip file created successfully', zipName);
                        return '/uploads/' + zipName;
                    } catch (error) {
                        console.error('磅单导出错误:', error);
                        throw error;
                    } finally {
                        if (tempDir) {
                            await fs.promises.rm(tempDir, { recursive: true, force: true });
                        }
                    }
                });
            }
        },
        download_protocol_zip: {
            name: '下载协议签署ZIP',
            description: '导出范围内已签署协议的docx压缩包',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01' },
                company_id: { type: Number, have_to: false, mean: '公司ID', example: 22 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                url: { type: String, mean: '下载地址', example: 'https://abc' },
            },
            func: async function (body, token) {
                return await common.do_export_later(token, '协议签署导出', async () => {
                    const temp_dir = path.join('/database/uploads/', uuid.v4());
                    await fs.promises.mkdir(temp_dir, { recursive: true });

                    try {
                        const plans = await getPlansForProtocolExport(body, token);
                        const signed_plans = [];
                        for (const plan of plans) {
                            if (!protocol_lib.need_protocol(plan.stuff)) {
                                continue;
                            }
                            if (await protocol_lib.plan_protocol_signed(plan)) {
                                signed_plans.push(plan);
                            }
                        }
                        if (signed_plans.length === 0) {
                            throw { err_msg: '未找到已签署的协议' };
                        }

                        const zip_name = `协议签署导出_${uuid.v4()}.zip`;
                        const zip_path = path.join('/database/uploads/', zip_name);
                        const file_paths = [];
                        for (const plan of signed_plans) {
                            const full_plan = await util_lib.get_single_plan_by_id(plan.id);
                            if (!full_plan) {
                                continue;
                            }
                            const { buffer, filename } = await protocol_lib.generate_signed_docx_buffer(full_plan);
                            const file_path = path.join(temp_dir, filename);
                            await fs.promises.writeFile(file_path, buffer);
                            file_paths.push(file_path);
                        }
                        if (file_paths.length === 0) {
                            throw { err_msg: '未找到已签署的协议' };
                        }

                        const archive = archiver('zip', { zlib: { level: 9 } });
                        const output = fs.createWriteStream(zip_path);
                        archive.pipe(output);
                        await Promise.all(file_paths.map(async (file_path) => {
                            const file_data = await fs.promises.readFile(file_path);
                            archive.append(file_data, { name: path.basename(file_path) });
                        }));
                        await archive.finalize();
                        return '/uploads/' + zip_name;
                    } catch (error) {
                        console.error('协议签署导出错误:', error);
                        throw error;
                    } finally {
                        await fs.promises.rm(temp_dir, { recursive: true, force: true });
                    }
                });
            },
        },
        download_sc_contents_zip: {
            name: '下载安检登记表ZIP',
            description: '下载安检登记表ZIP',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2023-01-01' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2023-12-31' },
                export_type: { type: String, have_to: true, mean: '导出类型', example: 'sale_management' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                file_path: { type: String, mean: '文件路径', example: 'uploads/安检登记表_20230101_至_20231231.zip' },
            },
            func: async function (body, token) {
                try {
                    await common.do_export_later(token, '安检登记表导出', async () => {
                        let officegen = require('officegen');
                        let plans = [];
                        switch (body.export_type) {
                            case 'sale_management':
                                plans = await plan_lib.filter_plan4manager(body, token);
                                break;
                            case 'buy_management':
                                plans = await plan_lib.filter_plan4manager(body, token, true);
                                break;
                            case 'customer':
                                if (await shouldUseManagerFilterByStatContext(body, token)) {
                                    plans = await plan_lib.filter_plan4manager(body, token, false);
                                } else {
                                    plans = await plan_lib.filter_plan4user(body, token);
                                }
                                break;
                            case 'supplier':
                                if (await shouldUseManagerFilterByStatContext(body, token)) {
                                    plans = await plan_lib.filter_plan4manager(body, token, true);
                                } else {
                                    plans = await plan_lib.filter_plan4user(body, token, true);
                                }
                                break;
                            default:
                                throw { err_msg: '类型错误' };
                        }
                        if (plans.length === 0) {
                            throw { err_msg: '未找到安检信息' };
                        }
                        const archive = archiver('zip', { zlib: { level: 9 } });
                        let zip_name = `安检登记表_${uuid.v4().split('-')[0]}_${body.start_time}_至_${body.end_time}.zip`;
                        const zipOutput = fs.createWriteStream(path.resolve('/database/uploads/', zip_name));
                        archive.pipe(zipOutput);

                        const filePaths = [];

                        for (let index = 0; index < plans.length; index++) {
                            const plan = plans[index];
                            let archive_plan = await plan_lib.replace_plan2archive(plan);
                            if (!archive_plan) {
                                continue;
                            }
                            console.log(`开始创建安检登记表 - 计划ID: ${plan.id}`);
                            let doc = officegen('docx');
                            doc.createP({ align: 'center' }).addText(`${archive_plan.stuff.company.name}安检信息检查记录表`, { font_size: 22 });
                            const commonOpts = { cellColWidth: 4000, align: 'left' };
                            const headerOpts = { ...commonOpts, b: true, sz: '22', shd: { fill: 'D9EAD3' } };
                            const valueOpts = { ...commonOpts, sz: '22' };
                            let table = [
                                [{ val: '安检项目名称', opts: headerOpts }, { val: '输入内容', opts: headerOpts }],
                            ];
                            doc.createP({ align: 'left' }).addText('基础信息', { font_size: 18 });
                            // 基础信息
                            let basicInfoTable = [];
                            const addRow = (label, value) => {
                                basicInfoTable.push([
                                    { val: label, opts: headerOpts },
                                    { val: value, opts: valueOpts },
                                ]);
                            };

                            addRow('主车号', archive_plan.main_vehicle?.plate);
                            addRow('挂车号', archive_plan.behind_vehicle?.plate);
                            addRow('司机姓名', archive_plan.driver?.name);
                            addRow('司机电话', archive_plan.driver?.phone);
                            addRow('身份证号', archive_plan.driver?.id_card);
                            addRow('计划日期', archive_plan.plan_time);

                            doc.createTable(basicInfoTable, { tableColWidth: 8000 });
                            // 安检项目内容
                            let sc_info = archive_plan.sc_info;
                            doc.createP({ align: 'left' }).addText('安检信息', { font_size: 18 });
                            if (sc_info && sc_info.length > 0) {
                                sc_info.forEach(item => {
                                    // 安检登记项为可导出且为输入项
                                    if (item.add_to_export && item.need_input) {
                                        table.push([{ val: item.name, opts: valueOpts }, { val: item?.sc_content?.input, opts: valueOpts }]);
                                    }
                                });
                            }
                            doc.createTable(table, { tableColWidth: 8000 });
                            let filename = `安检登记表_${plan.id}-${plan.main_vehicle.plate}-${plan.behind_vehicle.plate}.docx`;
                            let download_path = path.resolve('/database/uploads/', filename);
                            let out = fs.createWriteStream(download_path, { encoding: 'utf8' });
                            out.on('error', function (err) {
                                console.log(err);
                            });
                            await new Promise((resolve, reject) => {
                                doc.generate(out, {
                                    finalize: resolve,
                                    error: reject
                                });
                            });
                            filePaths.push(download_path);
                        }
                        for (const filePath of filePaths) {
                            archive.append(fs.createReadStream(filePath), { name: path.basename(filePath) });
                        }
                        zipOutput.on('close', async () => {
                            console.log('安检登记表ZIP文件创建成功,大小:' + archive.pointer() + ' bytes');
                            // 删除打包前的文件
                            await Promise.all(filePaths.map(async (filePath) => {
                                await fs.promises.unlink(filePath);
                            }));
                        });

                        archive.finalize();
                        return '/uploads/' + zip_name;
                    });


                } catch (error) {
                    console.error('安检登记表导出失败', error);
                    throw error;
                }
            },
        },
        set_order_prefer: {
            name: '设置订单偏移',
            description: '设置订单偏移',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                begin_offset: { type: Number, have_to: true, mean: '开始偏移', example: 0 },
                end_offset: { type: Number, have_to: true, mean: '结束偏移', example: 0 },
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true },
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                if (user) {
                    user.prefer_order_begin_offset = body.begin_offset;
                    user.prefer_order_end_offset = body.end_offset;
                    await user.save();
                    return { result: true };
                }
                else {
                    throw { err_msg: '用户不存在' };
                }
            },
        },
        driver_get_paper: {
            name: '司机获取试卷',
            description: '司机获取试卷',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                papers: { type: Array, mean: '试卷', explain: api_param_result_define.exam_paper_info },
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let ret = { papers: [], total: 0 };
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                let stuff = plan.stuff;
                if (driver && stuff) {
                    ret = await exam_lib.get_all_paper(stuff, body.pageNo);
                    ret.papers.forEach(item => {
                        item.questions.forEach(ele_q => {
                            ele_q.option_answers.forEach(ele => {
                                ele.is_correct = undefined;
                            })
                        });
                    });
                }
                else {
                    throw { err_msg: '无法获取' };
                }
                return ret;
            },
        },
        commit_answers: {
            name: '提交答案',
            description: '提交答案',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                paper_id: { type: Number, have_to: true, mean: '试卷ID', example: 1 },
                name: { type: String, have_to: true, mean: '姓名', example: '张三' },
                answers: {
                    type: Array, have_to: true, mean: '答案', explain: {
                        answer_id: { type: Number, have_to: true, mean: '答案ID', example: 1 },
                    }
                },
            },
            result: {
                result: { type: Boolean, mean: '提交结果', example: true },
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let ret = { result: false };
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (plan && driver && await driver.hasPlan(plan)) {
                    let sq = db_opt.get_sq();
                    let paper = await sq.models.exam_paper.findByPk(body.paper_id);
                    let all_question_count = await paper.countQuestions();
                    let correct_count = 0;
                    for (let index = 0; index < body.answers.length; index++) {
                        const aid = body.answers[index].answer_id;
                        let answer = await sq.models.option_answer.findByPk(aid);
                        let question = await answer.getQuestion();
                        if (await paper.hasQuestion(question) && answer.is_correct) {
                            correct_count++;
                        }
                    }
                    let score = correct_count / all_question_count * 100;
                    if (score >= paper.pass_score) {
                        let exam = await sq.models.exam.create({ name: body.name });
                        await exam.setPlan(plan);
                        await exam.setExam_paper(paper);
                        await exam.setDriver(driver);
                        for (let index = 0; index < body.answers.length; index++) {
                            const aid = body.answers[index].answer_id;
                            let tmp = await sq.models.exam_answer.create();
                            await tmp.setExam(exam);
                            tmp.optionAnswerId = aid;
                            await tmp.save();
                        }
                        exam.score = parseFloat(score.toFixed(2));
                        await exam.save();
                        ret.result = true;
                    }
                    else {
                        throw { err_msg: '未及格，请重新作答' };
                    }
                }
                else {
                    throw { err_msg: '无法提交' };
                }
                return ret;
            },
        },
        driver_get_exam: {
            name: '司机获取考试',
            description: '司机获取考试',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                exams: { type: Array, mean: '考试', explain: api_param_result_define.exam_info },
            },
            func: async function (body, token) {
                let ret = { exams: [] }
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (driver && plan && await driver.hasPlan(plan)) {
                    ret.exams = await exam_lib.get_exam_by_plan(plan);
                }
                else {
                    throw { err_msg: '无法获取' };
                }
                return ret;
            }
        },
        clean_table_data: {
            name: '清除冗余数据',
            description: '清除冗余数据',
            is_write: true,
            is_get_api: false,
            params: {},
            result: {
                msg: { type: String, mean: '结果' },
            },
            func: async function (body) {
                try {
                    // 清除driver表脏数据
                    if (body.table == "driver") {
                        await clean_driver.cleanDriverData();
                        return { msg: '清除成功' };
                    }
                    else if (body.table == "vehicle") {
                        await clean_driver.cleanVehicleData();
                        return { msg: '清除成功' };
                    }
                    else {
                        return { msg: '参数错误' };
                    }

                } catch (error) {
                    return { msg: `清除失败${error}` };
                }
            },
        },
        get_company_attach: {
            name: '获取公司附件',
            description: '获取公司附件',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
            },
            result: {
                attach: { type: String, mean: '附件', example: 'https://www.baidu.com' },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { attach: company.attachment };
            }
        },
        set_company_attach: {
            name: '设置公司附件',
            description: '设置公司附件',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                attach: { type: String, have_to: true, mean: '附件路径', example: 'AAAA' }
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                company.attachment = body.attach;
                await company.save();
                return { result: true };
            }
        },
        search_valid_plan_by_plate_id: {
            name: '根据车牌号或身份证查询有效计划',
            description: '根据车牌号或身份证查询有效计划',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                plate: { type: String, have_to: false, mean: '车牌号', example: '粤B12345' },
                id_card: { type: String, have_to: false, mean: '身份证', example: '123456789' }
            },
            result: {
                result: { type: Boolean, mean: '查询结果', example: true },
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let ret = { result: false };
                let plate = body.plate;
                let id_card = body.id_card;
                let company = await rbac_lib.get_company_by_token(token);
                let stuff = await company.getStuff();
                let meta_search = { mainVehicleId: -1 };
                if (plate) {
                    let mv = await sq.models.vehicle.findOne({ where: { plate: plate } });
                    if (mv) {
                        meta_search = { mainVehicleId: mv.id };
                    }
                }
                else if (id_card) {
                    let driver = await sq.models.driver.findOne({ where: { id_card: id_card } });
                    if (driver) {
                        meta_search = { driverId: driver.id };
                    }
                }
                meta_search[db_opt.Op.or] = [
                    {
                        is_buy: true,
                        status: 1,
                    },
                    {
                        is_buy: false,
                        status: 2,
                    }
                ];
                meta_search.plan_time = moment().format('YYYY-MM-DD');
                meta_search.stuffId = { [db_opt.Op.in]: stuff.map(item => item.id) };

                let plan = await sq.models.plan.findOne({
                    where: meta_search
                });
                if (plan) {
                    ret.result = true;
                }
                return ret;
            }
        },
        get_all_sys_notices: {
            name: '获取全部系统通知',
            description: '获取全部系统通知',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                notices: {
                    type: Array, mean: '系统通知列表', explain: {
                        id: { type: Number, mean: '通知ID', example: 1 },
                        message: { type: String, mean: '通知内容', example: '系统维护通知' },
                        is_published: { type: Boolean, mean: '发布状态', example: true },
                        createdAt: { type: String, mean: '创建时间', example: '2022-01-01 00:00:00' },
                    }
                }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let ret = { notices: [] };
                let notices = await sq.models.sys_notice.findAll({
                    order: [['createdAt', 'DESC']]
                });
                notices.forEach(notice => {
                    notice.createdAt = moment(notice.createdAt).format('YYYY-MM-DD HH:mm:ss');
                });
                ret.notices = notices;
                return ret;
            }
        },
        get_published_notice: {
            name: '获取已发布的最新通知',
            description: '获取已发布的最新通知',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                notice: {
                    type: Object, mean: '最新通知对象', explain: {
                        id: { type: Number, mean: '通知ID', example: 1 },
                        message: { type: String, mean: '通知内容', example: '系统维护通知' },
                        is_published: { type: Boolean, mean: '发布状态', example: true },
                        createdAt: { type: String, mean: '创建时间', example: '2022-01-01 00:00:00' },
                    }
                }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let notice = await sq.models.sys_notice.findOne({
                    where: {
                        is_published: true
                    },
                    order: [['createdAt', 'DESC']]
                });
                if (notice) {
                    notice.createdAt = moment(notice.createdAt).format('YYYY-MM-DD HH:mm:ss');
                    return { notice };
                } else {
                    return {};
                }
            }
        },
        set_sys_notice: {
            name: '设置系统通知',
            description: '设置系统通知',
            is_write: true,
            is_get_api: false,
            need_rbac: true,
            params: {
                message: { type: String, have_to: true, mean: '通知内容', example: '系统维护通知' },
                creator_name: { type: String, have_to: true, mean: '添加人姓名', example: '管理员' },
                is_published: { type: Boolean, have_to: false, mean: '是否发布', example: true }
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let notice = await sq.models.sys_notice.create({
                    message: body.message,
                    creator_name: body.creator_name,
                    is_published: body.is_published
                });
                if (notice) {
                    return { result: true };
                } else {
                    throw { err_msg: '设置系统通知失败' };
                }
            }
        },
        delete_sys_notice: {
            name: '删除系统通知',
            description: '删除系统通知',
            is_write: true,
            is_get_api: false,
            need_rbac: true,
            params: {
                notice_id: { type: Number, have_to: true, mean: '通知ID', example: 1 }
            },
            result: {
                result: { type: Boolean, mean: '删除结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let notice = await sq.models.sys_notice.findByPk(body.notice_id);
                if (notice) {
                    await notice.destroy();
                    return { result: true };
                } else {
                    throw { err_msg: '通知不存在' };
                }
            }
        },
        set_qualification_expire_date: {
            name: '设置公司资质有效期',
            description: '设置公司资质有效期',
            is_write: true,
            is_get_api: false,
            need_rbac: false,
            params: {
                expire_date: { type: String, have_to: true, mean: '资质有效期', example: '2048-10-31' }
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                if (company) {
                    company.qualification_expiration_date = body.expire_date;
                    await company.save();
                    return { result: true };
                } else {
                    throw { err_msg: '无权限' };
                }
            }
        },
        get_qualification_expire_date: {
            name: '获取公司资质有效期',
            description: '获取公司资质有效期',
            is_write: false,
            is_get_api: false,
            need_rbac: false,
            params: {},
            result: {
                expire_date: { type: String, mean: '资质有效期', example: '2048-10-31' }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                if (company) {
                    return { expire_date: company.qualification_expiration_date || '' };
                } else {
                    throw { err_msg: '无权限' };
                }
            }
        },
        get_verify_pic: {
            name: '获取图片验证码',
            description: '获取图片验证码',
            is_write: false,
            is_get_api: false,
            need_rbac: false,
            params: {
                isMath: { type: Boolean, have_to: false, mean: '是否数学表达式', example: false },
                width: { type: Number, have_to: false, mean: '图片宽度', example: 100 },
                height: { type: Number, have_to: false, mean: '图片高度', example: 30 },
                mathMin: { type: Number, have_to: false, mean: '算式中的最小值', example: 1 },
                mathMax: { type: Number, have_to: false, mean: '算式中的最大值', example: 100 },
                noise: { type: Number, have_to: false, mean: '干扰数量', example: 3 },
            },
            result: {
                captchaBase64: { type: String, mean: '验证码图片, 直接设置到img标签的url里', example: 'data:image/svg+xml;base64,PHN2ZyB4bWxulsbD0ibm9uZSIvPjwvc3ZnPg==' }
            },
            func: async function (body, token) {
                const {
                    isMath = false,
                    width = 150,
                    height = 50,
                    noise = 3,
                    mathMin = 3,
                    mathMax = 20
                } = body;
                let captcha;
                if (isMath) {
                    captcha = svgCaptcha.createMathExpr({ width, height, noise, mathMax, mathMin, color: true, background: '#cc9966' });
                } else {
                    captcha = svgCaptcha.create({ width, height, noise, color: true, background: '#cc9966', ignoreChars: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ10' });
                }
                mcache.put(token, captcha.text, 1000 * 60);

                const base64Data = Buffer.from(captcha.data).toString('base64');
                return {
                    captchaBase64: `data:image/svg+xml;base64,${base64Data}`
                };
            }
        },
        need_verify_pic: {
            name: '是否开启竞价验证码',
            description: '是否开启竞价验证码',
            is_write: false,
            is_get_api: false,
            need_rbac: true,
            params: {
                flag: { type: Boolean, have_to: false, mean: '是否开启竞价验证码', example: 'false = 关闭验证码校验， default = true' }
            },
            result: {
                result: { type: Boolean, mean: '设置结果', example: true }
            },
            func: async function (body, token) {
                const {
                    flag = true
                } = body;

                mcache.put('is_skip_verify', !flag);
                return {
                    result: true
                };
            }
        },
        get_wx_msg_config: {
            name: '获取微信消息配置',
            description: '获取微信消息配置',
            is_write: false,
            is_get_api: false,
            need_rbac: true,
            params: {},
            result: api_param_result_define.wx_msg_template_define(false),
            func: async function () {
                let ret = await wx_api_util.get_template_id();
                return ret;
            }
        },
        set_wx_msg_config: {
            name: '设置微信消息配置',
            description: '设置微信消息配置',
            is_write: true,
            is_get_api: false,
            need_rbac: true,
            params: api_param_result_define.wx_msg_template_define(true),
            result: {
                result: { type: Boolean, mean: '设置结果', example: true }
            },
            func: async function (body, token) {
                const filePath = path.resolve('/database/wx_msg_config.json');
                try {
                    await fs.promises.writeFile(filePath, JSON.stringify(body, null, 2), 'utf-8');
                    return { result: true };
                } catch (error) {
                    console.error('写入微信消息配置文件失败:', error);
                    return { result: false };
                }
            },
        },
        get_show_sc_in_field: {
            name: '获取在排队车辆处显示证件检查',
            description: '获取在排队车辆处显示证件检查',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                show_sc_in_field: { type: Boolean, mean: '是否显示证件检查', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { show_sc_in_field: company.show_sc_in_field };
            }
        },
        get_dup_not_permit: {
            name: '获取重复不允许录入',
            description: '获取重复不允许录入',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                dup_not_permit: { type: Boolean, mean: '是否开启重复不允许录入', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { dup_not_permit: company.dup_not_permit };
            }
        },
        get_buy_config_hard: {
            name: '获取采购严格模式',
            description: '获取采购严格模式',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                buy_config_hard: { type: Boolean, mean: '是否开启严格模式', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { buy_config_hard: company.buy_config_hard };
            }
        },
        get_check_contract_expiration: {
            name: '获取订单确认合同到期检查配置',
            description: '获取订单确认时是否检查合同或合同物料有效期',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                check_contract_expiration: { type: Boolean, mean: '是否检查合同到期', example: false }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { check_contract_expiration: company.check_contract_expiration };
            }
        },
        get_push_messages_writable_roles: {
            name: '获取推送消息可写角色',
            description: '获取推送消息可写角色',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                push_messages_writable_roles: { type: Boolean, mean: '是否只推送消息给可写角色', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { push_messages_writable_roles: company.push_messages_writable_roles };
            }
        },
        get_ticket_hasOrhasnt_place: {
            name: '获取榜单是否显示装卸车地点',
            description: '获取榜单是否显示装卸车地点',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                ticket_hasOrhasnt_place: { type: Boolean, mean: '是否显示装卸车地点', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { ticket_hasOrhasnt_place: company.ticket_hasOrhasnt_place };
            }
        },
        get_access_control_permission: {
            name: '获取门禁权限',
            description: '获取门禁权限',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                access_control_permission: { type: Boolean, mean: '是否开启门禁权限', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { access_control_permission: company.access_control_permission };
            }
        },
        get_change_finished_order_price_switch: {
            name: '获取已完成订单改价开关',
            description: '获取已完成订单改价开关',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                change_finished_order_price_switch: { type: Boolean, mean: '是否开启已完成订单改价', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { change_finished_order_price_switch: company.change_finished_order_price_switch };
            }
        },
        get_need_driver_confirm: {
            name: '获取出厂是否需要司机确认',
            description: '获取出厂是否需要司机确认',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                need_driver_confirm: { type: Boolean, mean: '是否需要司机确认', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { need_driver_confirm: company.need_driver_confirm };
            }
        },
        get_barriergate_control_permission: {
            name: '获取闸杆权限',
            description: '获取闸杆权限',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                barriergate_control_permission: { type: Boolean, mean: '是否开启闸杆权限', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { barriergate_control_permission: company.barriergate_control_permission };
            }
        },
        get_device_permission_control: {
            name: '获取设备权限控制开关',
            description: '获取是否启用设备权限控制',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                device_permission_control: { type: Boolean, mean: '是否启用设备权限控制', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { device_permission_control: company.device_permission_control };
            }
        },
        get_is_allowed_order_return: {
            name: '获取是否允许订单回退',
            description: '获取是否允许订单回退',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                is_allowed_order_return: { type: Boolean, mean: '是否允许订单回退', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { is_allowed_order_return: company.is_allowed_order_return };
            }
        },
        get_support_location_detail: {
            name: '获取卸车地点支持细节输入',
            description: '获取卸车地点支持细节输入',
            is_write: false,
            is_get_api: false,
            params: {
                company_id: { type: Number, have_to: false, mean: '公司ID', example: 1 }
            },
            result: {
                support_location_detail: { type: Boolean, mean: '是否支持卸车地点细节输入', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                if (body.company_id) {
                    company = await db_opt.get_sq().models.company.findByPk(body.company_id);
                }
                return { support_location_detail: company.support_location_detail };
            }
        },
        get_the_order_display_price: {
            name: '获取订单列表是否显示价格',
            description: '获取订单列表是否显示价格',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                is_the_order_display_price: { type: Boolean, mean: '是否显示价格', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { is_the_order_display_price: company.is_the_order_display_price };
            }
        },
        copy_stuff_safe_check_config: {
            name: '复制物料安检配置',
            description: '复制物料现场检查或证件要求配置',
            is_write: true,
            is_get_api: false,
            params: {
                source_stuff_id: { type: Number, have_to: false, mean: '来源物料ID', example: 1 },
                destination_stuff_id: { type: Number, have_to: false, mean: '目标物料ID', example: 2 },
                source: { type: Number, have_to: false, mean: '来源物料ID(兼容字段)', example: 1 },
                destination: { type: Number, have_to: false, mean: '目标物料ID(兼容字段)', example: 2 },
                copy_type: { type: String, have_to: true, mean: '复制类型: 现场检查/证件要求', example: '现场检查' },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const login_company = await rbac_lib.get_company_by_token(token);
                if (!login_company) {
                    throw { err_msg: '登录状态无效' };
                }
                const source_stuff_id = parse_stuff_id(body.source_stuff_id || body.source);
                const destination_stuff_id = parse_stuff_id(body.destination_stuff_id || body.destination);
                if (!source_stuff_id || !destination_stuff_id) {
                    throw { err_msg: '请提供有效的来源和目标物料ID' };
                }
                const normalized_type = normalize_copy_type(body.copy_type);
                if (!normalized_type) {
                    throw { err_msg: 'copy_type 仅支持: field_check 或 sc_req' };
                }
                const { sq, source_stuff, destination_stuff } = await get_source_and_destination_stuff(source_stuff_id, destination_stuff_id);
                await sq.transaction({ savepoint: true }, async (transaction) => {
                    if (normalized_type === 'field_check') {
                        await copy_field_check_config(source_stuff, destination_stuff, transaction);
                    } else {
                        await copy_sc_req_config(source_stuff, destination_stuff, transaction);
                    }
                });
                return { result: true };
            }
        },
        get_module_write_permission: {
            name: '获取模块写权限',
            description: '获取当前用户对指定模块是否有写权限',
            is_write: false,
            is_get_api: false,
            params: {
                module: { type: String, have_to: true, mean: '模块名', example: 'sale_management' }
            },
            result: {
                has_write_permission: { type: Boolean, mean: '是否有写权限', example: true }
            },
            func: async function (body, token) {
                const permission_err = await rbac_lib.rbac_check(token, body.module, true);
                return { has_write_permission: permission_err.length === 0 };
            }
        },
        get_hide_order_detail_price: {
            name: '获取订单详情是否隐藏价格',
            description: '获取订单详情是否隐藏价格',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                hide_order_detail_price: { type: Boolean, mean: '是否隐藏订单详情价格', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return { hide_order_detail_price: company.hide_order_detail_price };
            }
        },
        update_user_signature: {
            name: '更新司机签名',
            description: '更新司机签名图片',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                signature_pic: { type: String, have_to: true, mean: '签名图片路径', example: '/uploads/signature.png' },
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' }
            },
            result: {
                result: { type: Boolean, mean: '更新结果', example: true }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                if (driver) {
                    driver.signature_pic = body.signature_pic;
                    await driver.save();
                    return { result: true };
                } else {
                    throw { err_msg: '司机未找到' };
                }
            }
        },
        get_user_signature: {
            name: '获取司机签名',
            description: '获取司机签名图片',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '微信open_id', example: 'open_id' },
            },
            result: {
                signature_pic: { type: String, mean: '签名图片路径', example: '/uploads/signature.png' }
            },
            func: async function (body, token) {
                let sq = db_opt.get_sq();
                let driver = await sq.models.driver.findOne({ where: { open_id: body.open_id } });
                if (driver) {
                    return { signature_pic: driver.signature_pic || '' };
                } else {
                    throw { err_msg: '司机未找到' };
                }
            }
        },
        driver_get_protocol: {
            name: '司机获取计划协议',
            description: '获取计划协议内容及签署状态',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 }
            },
            result: api_param_result_define.plan_protocol_info,
            func: async function (body, token) {
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (!plan || plan.status == 3) {
                    throw create_api_error('计划不存在');
                }
                if (plan.driver.open_id != body.open_id) {
                    throw create_api_error('无权操作该计划');
                }
                return await protocol_lib.get_plan_protocol_info(plan);
            }
        },
        driver_sign_protocol: {
            name: '司机签署计划协议',
            description: '提交计划协议某一签名人的手写签名',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                open_id: { type: String, have_to: true, mean: '司机open_id', example: 'open_id' },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                signer_name: { type: String, have_to: true, mean: '签名人', example: '司机' },
                sign_pic: { type: String, have_to: true, mean: '签名图片路径', example: '/uploads/sign.png' },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true },
                all_signed: { type: Boolean, mean: '是否全部签署完成', example: false },
            },
            func: async function (body, token) {
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (!plan || plan.status == 3) {
                    throw create_api_error('计划不存在');
                }
                if (plan.driver.open_id != body.open_id) {
                    throw create_api_error('无权操作该计划');
                }
                await protocol_lib.save_sign(plan, body.signer_name, body.sign_pic);
                const all_signed = await protocol_lib.plan_protocol_signed(plan);
                return { result: true, all_signed };
            }
        },
        verify_ticket_qr: {
            name: '验证磅单二维码',
            description: '验证扫码得到的字符串是否为官方磅单链接',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                qr_content: { type: String, have_to: true, mean: '扫码得到的字符串', example: 'https://console.d8sis.cn/mobile/#/subPage1/Ticket?id=1' }
            },
            result: {
                valid: { type: Boolean, mean: '是否为官方磅单', example: true },
                qr_content: { type: String, mean: '二维码内容', example: 'https://console.d8sis.cn/mobile/#/subPage1/Ticket?id=1' }
            },
            func: async function (body, token) {
                return verifyTicketQrContent(body.qr_content);
            }
        },
        test_t_plus: {
            name: '测试T+接口',
            description: '测试T+接口',
            need_rbac: true,
            is_write: false,
            is_get_api: false,
            params: {
                test_param: { type: String, have_to: false, mean: '测试参数', example: 'test' },
                test_body: { type: String, have_to: false, mean: '测试body', example: 'test' },
                test_url: { type: String, have_to: true, mean: '测试url', example: 'test' },
                test_method: { type: String, have_to: true, mean: '测试method', example: 'test' },
            },
            result: {
                result: { type: String, mean: '测试结果', example: 'result' },
            },
            func: async function (body, token) {
                let ret = await t_plus_lib.req2tplus(
                    body.test_method,
                    body.test_url, JSON.parse(body.test_param),
                    JSON.parse(body.test_body),
                    await rbac_lib.get_company_by_token(token));
                return { result: JSON.stringify(ret) };
            },
        },
        llm_export: {
            name: '执行大模型导出',
            description: '执行大模型导出操作',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                export_description: { type: String, have_to: true, mean: '导出描述', example: 'test' }
            },
            result: {
                result: { type: Boolean, mean: '请求结果', example: true },
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                if (user) {
                    let new_record = await user.createLlm_export_record({
                        export_description: body.export_description,
                        export_result: '',
                        export_time: moment().format('YYYY-MM-DD HH:mm:ss'),
                        status: 0,
                    });
                    setTimeout(async () => {
                        try {
                            let startTime = Date.now();
                            let sql = await qwen_lib.qwenChat(qwen_lib.make_export_prompt(body.export_description, user.phone));
                            sql = String(sql).replace(/^```(?:sql)?\s*/i, '').replace(/\s*```$/, '').trim();
                            let fileName = `llm_export_${new_record.id}_${Date.now()}.csv`;
                            await new_record.update({ sql: sql });
                            await sql2csvfile(sql, fileName, user.phone);
                            let chart_result = await qwen_lib.qwenChat(qwen_lib.make_chart_prompt(body.export_description, `/database/uploads/${fileName}`));
                            let spend = Math.floor((Date.now() - startTime) / 1000);
                            await new_record.update({ export_result: `/uploads/${fileName}`, status: 1, spend: spend, chart_result: chart_result, sql: sql });
                        } catch (error) {
                            await new_record.update({ export_result: error.message || String(error), status: 2 });
                        }
                    }, 200);
                }
                else {
                    throw create_api_error('请先登录');
                }

                return { result: true }
            },
        },
        llm_dup_execute: {
            name: '重复执行大模型导出',
            description: '重复执行大模型导出',
            need_rbac: false,
            is_write: false,
            is_get_api: false,
            params: {
                export_id: { type: Number, mean: '导出记录ID', have_to: true, example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '操作是否成功', example: true },
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                if (!user) {
                    throw create_api_error('请先登录');
                }
                let record = await user.getLlm_export_records({ where: { id: body.export_id } });
                if (!record || !record.length) {
                    throw create_api_error('导出记录不存在');
                }
                record = record[0];
                let new_record = await user.createLlm_export_record({
                    export_description: record.export_description,
                    status: 0, spend: 0, chart_result: record.chart_result, sql: record.sql,
                    export_time: moment().format('YYYY-MM-DD HH:mm:ss')
                });
                let fileName = `llm_export_${new_record.id}_${Date.now()}.csv`;
                await sql2csvfile(new_record.sql, fileName, user.phone);
                new_record.export_result = `/uploads/${fileName}`;
                new_record.status = 1
                await new_record.save();
                return { result: true }
            },
        },
        list_le_records: {
            name: '列出大模型导出记录',
            description: '列出大模型导出记录',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {},
            result: {
                records: {
                    type: Array, mean: '导出记录列表', explain: {
                        id: { type: Number, mean: '记录ID', example: 1 },
                        export_description: { type: String, mean: '导出描述', example: '导出全部记录' },
                        export_result: { type: String, mean: '导出结果', example: '/uploads/llm_export_1_1680000000000.csv' },
                        export_time: { type: String, mean: '导出时间', example: '2024-06-01 12:00:00' },
                        status: { type: Number, mean: '导出状态，0: 未导出, 1: 成功, 2: 失败', example: 1 },
                        spend: { type: Number, mean: '消耗秒数', example: 5 },
                        chart_result: { type: String, mean: '大模型生成的ECharts option配置JSON', example: '{"title":{"text":"示例"}}' },
                    }
                },
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                if (!user) {
                    throw create_api_error('请先登录');
                }
                let records = await user.getLlm_export_records({
                    order: [['id', 'DESC']],
                    limit: 20,
                    offset: body.pageNo * 20,
                });
                let total = await user.countLlm_export_records();
                return { records: records, total: total }
            }
        },
        get_permitted_companies: {
            name: '获取用户可访问的公司',
            description: '获取用户可访问的公司列表',
            need_rbac: false,
            is_write: false,
            is_get_api: true,
            params: {
            },
            result: {
                companies: {
                    type: Array, mean: '可访问的公司列表', explain: {
                        id: { type: Number, mean: '公司ID', example: 1 },
                        name: { type: String, mean: '公司名称', example: '示例公司' }
                    }
                }
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                let orig_company = await rbac_lib.get_company_by_token(token);
                await rbac_lib.connect_user2permitted_company(user, orig_company);
                let rows = await user.getPermitted_companies({
                    order: [['id', 'ASC']],
                    limit: 20,
                    offset: body.pageNo * 20,
                });
                let count = await user.countPermitted_companies();
                return { companies: rows, total: count };
            }
        },
        add_permitted_company: {
            name: '添加用户可访问的公司',
            description: '添加用户可访问的公司',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, mean: '公司ID',have_to:true, example: 1 }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                let company = await rbac_lib.get_company_by_id(body.id);
                await rbac_lib.connect_user2permitted_company(user, company);
                return { result: true };
            }
        },
        remove_permitted_company: {
            name: '移除用户可访问的公司',
            description: '移除用户可访问的公司',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, mean: '公司ID',have_to:true, example: 1 }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                let company = await rbac_lib.get_company_by_id(body.id);
                await rbac_lib.disconnect_user2permitted_company(user, company);
                return { result: true };
            }
        },
        switch_company:{
            name: '切换公司',
            description: '切换当前操作的公司',
            need_rbac: false,
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, mean: '公司ID',have_to:true, example: 1 }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let user = await rbac_lib.get_user_by_token(token);
                let company = await rbac_lib.get_company_by_id(body.id);
                if (await user.hasPermitted_company(company)) {
                    const original_company = await user.getCompany();
                    if (original_company) {
                        await rbac_lib.connect_user2permitted_company(user, original_company);
                    }
                    await user.setCompany(company);
                }
                else
                {
                    throw { err_msg: '无权限访问该公司' }
                }
                return { result: true };
            }
        },
    },
}