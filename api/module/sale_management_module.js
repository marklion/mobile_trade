const api_param_result_define = require('../api_param_result_define');
const plan_lib = require('../lib/plan_lib');
const rbac_lib = require('../lib/rbac_lib');
const db_opt = require('../db_opt');
const common = require('./common');
const moment = require('moment');
const util_lib = require('../lib/util_lib');
const group_lib = require('../lib/group_lib');

function normalize_price(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) {
        throw { err_msg: '价格格式错误' };
    }
    return Number(n.toFixed(2));
}

async function resolve_contract_context_company(token, stat_context_company_id, need_write = false) {
    return await plan_lib.resolve_sale_contract_context_company(token, stat_context_company_id, need_write);
}

const STUFF_FOR_CONTRACT_PAGE_SIZE = 20;

function prefix_contract_stuff_names(rows, home_company) {
    rows.forEach((item) => {
        const should_prefix_member_company_name = home_company.is_group
            && item.company
            && item.company.id !== home_company.id;
        if (should_prefix_member_company_name) {
            item.name = `${item.company.name}-${item.name}`;
        }
    });
}

function prefix_contract_stuff_in_contracts(contracts, home_company) {
    if (!home_company || !home_company.is_group || !Array.isArray(contracts)) {
        return;
    }
    contracts.forEach((contract) => {
        if (contract.stuff && contract.stuff.length) {
            prefix_contract_stuff_names(contract.stuff, home_company);
        }
        (contract.contract_stuff_prices || []).forEach((price) => {
            if (price.stuff) {
                prefix_contract_stuff_names([price.stuff], home_company);
            }
        });
        (contract.contract_stuff_schemes || []).forEach((scheme_row) => {
            if (scheme_row.stuff) {
                prefix_contract_stuff_names([scheme_row.stuff], home_company);
            }
        });
    });
}

async function list_contract_selectable_stuff_company_ids(home_company, context_company, user) {
    const company_ids = [context_company.id];
    const group_company = home_company.is_group ? home_company : (context_company.is_group ? context_company : null);
    if (!group_company || !user) {
        return { company_ids: [...new Set(company_ids)], group_company: null };
    }
    company_ids.push(group_company.id);
    const all_members = await group_company.getGroup_member_companies({ attributes: ['id'] });
    company_ids.push(...all_members.map((m) => m.id));
    return { company_ids: [...new Set(company_ids)], group_company };
}

function build_contract_stuff_order(sq, priority_company_id, group_company_id) {
    const priority_id = Number(priority_company_id);
    const group_id = group_company_id != null ? Number(group_company_id) : null;
    if (!Number.isFinite(priority_id)) {
        return [['companyId', 'ASC'], ['id', 'ASC']];
    }
    if (group_id != null && Number.isFinite(group_id)) {
        return [
            [sq.literal(`CASE WHEN \`stuff\`.\`companyId\` = ${priority_id} THEN 0 WHEN \`stuff\`.\`companyId\` = ${group_id} THEN 1 ELSE 2 END`), 'ASC'],
            ['id', 'ASC'],
        ];
    }
    return [['companyId', 'ASC'], ['id', 'ASC']];
}

async function resolve_contract_stuff_operate_context(token, body) {
    const home_company = await rbac_lib.get_company_by_token(token);
    const company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
    const group_company = home_company && home_company.is_group ? home_company : company;
    const contract = await db_opt.get_sq().models.contract.findByPk(body.contract_id);
    const stuff = await db_opt.get_sq().models.stuff.findByPk(body.stuff_id);
    const stuff_company = stuff ? await stuff.getCompany() : null;
    let can_use_stuff = false;
    if (group_company && stuff_company) {
        if (stuff_company.id === company.id || stuff_company.id === group_company.id) {
            can_use_stuff = true;
        } else if (group_company.is_group && stuff_company.parentGroupCompanyId === group_company.id) {
            const user = await rbac_lib.get_user_by_token(token);
            can_use_stuff = !!(user && await group_lib.user_can_use_group_member_stuff(user.id, group_company, stuff_company.id, true));
        }
    }
    const permission_company = group_company || company;
    const can_operate = !!(contract && stuff && permission_company && can_use_stuff
        && await plan_lib.has_sale_contract_operate_permission(permission_company, contract));
    return { contract, stuff, can_operate };
}
module.exports = {
    name: 'sale_management',
    description: '销售管理',
    methods: {
        order_update: common.order_update,
        order_sale_confirm: {
            name: '销售订单确认',
            description: '销售订单确认',
            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await plan_lib.confirm_single_plan(body.plan_id, token);
                return { result: true };
            },
        },
        order_batch_confirm: {
            name: '批量确认',
            description: '批量确认',

            is_write: true,
            is_get_api: false,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01 12:00:00' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01 12:00:00' },
                status: { type: Number, have_to: false, mean: '状态码, 不填就是不过滤', example: 1 },
                stuff_id: { type: Number, have_to: false, mean: '货物ID', example: 1 },
                company_id: { type: Number, have_to: false, mean: '公司ID', example: 1 },
            },
            result: {

                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let ret = await plan_lib.batch_confirm(body, token);
                if (ret) {
                    throw { err_msg: '批量确认失败:' + ret };
                }
                else {
                    return { result: true };
                }
            },
        },
        order_sale_pay: {
            name: '手工验款',
            description: '手工验款',

            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                if (company.verify_pay_by_cash) {
                    throw { err_msg: '无权限，需要余额管理权限才能验款' }
                }
                await plan_lib.manual_pay_plan(body.plan_id, token);
                return { result: true };
            },
        },
        order_search: common.make_sold_order_search('销售订单查询', '销售订单查询', false, false),
        order_search_brief: common.make_sold_order_search('销售订单简要查询', '销售订单列表精简查询', false, true),
        get_order_by_id: common.get_order_by_id('sale_management'),
        order_rollback: {
            name: '销售订单回滚',
            description: '销售订单回滚',
            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                msg: { type: String, have_to: true, mean: '回滚原因', example: '回滚原因' },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await plan_lib.plan_rollback(body.plan_id, token, body.msg, false, null, true);
                return { result: true };
            }
        },
        close: {
            name: '关闭销售订单',
            description: '关闭销售订单',

            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await plan_lib.action_in_plan(body.plan_id, token, -1, async (plan, t) => {
                    await plan_lib.plan_close(plan, (await rbac_lib.get_user_by_token(token)).name, false, false, t);
                }, false, undefined, true);
                return { result: true };
            }
        },
        get_checkin_config: {
            name: '获取签到配置',
            description: '获取签到配置',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                lat: { type: Number, mean: '纬度', example: 1 },
                lon: { type: Number, mean: '经度', example: 1 },
                distance_limit: { type: Number, mean: '距离限制', example: 1 },
                check_in_stay_minutes: { type: Number, mean: '排队后多久自动过号', example: 1 },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return {
                    lat: company.pos_lat,
                    lon: company.pos_lon,
                    distance_limit: company.distance_limit,
                    check_in_stay_minutes: company.check_in_stay_minutes,
                }
            },
        },
        set_checkin_config: {
            name: '设置签到配置',
            description: '设置签到配置',
            is_write: true,
            is_get_api: false,
            params: {
                lat: { type: Number, have_to: true, mean: '纬度', example: 1 },
                lon: { type: Number, have_to: true, mean: '经度', example: 1 },
                distance_limit: { type: Number, have_to: true, mean: '距离限制', example: 1 },
                check_in_stay_minutes: { type: Number, have_to: false, mean: '排队后多久自动过号', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                company.pos_lat = body.lat;
                company.pos_lon = body.lon;
                company.distance_limit = body.distance_limit;
                company.check_in_stay_minutes = body.check_in_stay_minutes;
                await company.save();
                return { result: true };
            },
        },
        contract_update: {
            name: '更新合同',
            description: '更新合同',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                begin_time: { type: String, have_to: false, mean: '开始时间', example: '2020-01-01 12:00:00' },
                end_time: { type: String, have_to: false, mean: '结束时间', example: '2020-01-01 12:00:00' },
                number: { type: String, have_to: false, mean: '合同号', example: 1 },
                customer_code: { type: String, have_to: false, mean: '客户合同号', example: 1 },
                concern_stuff_date: { type: Boolean, have_to: false, mean: '是否分开设置物料有效期', example: false },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                let contract = await db_opt.get_sq().models.contract.findByPk(body.contract_id);
                const can_update = !!(
                    contract
                    && (
                        await plan_lib.has_sale_contract_operate_permission(company, contract)
                        || await company.hasBuy_contract(contract)
                    )
                );
                if (!can_update) {
                    throw { err_msg: '无权限' };
                }
                await plan_lib.update_contract(body.contract_id, body.begin_time, body.end_time, body.number, body.customer_code, body.concern_stuff_date);
                return { result: true };
            },
        },
        contract_make: {
            name: '生成合同',
            description: '生成合同',
            is_write: true,
            is_get_api: false,
            params: {
                customer_id: { type: Number, have_to: true, mean: '客户ID', example: 1 },
                begin_time: { type: String, have_to: false, mean: '开始时间', example: '2020-01-01 12:00:00' },
                end_time: { type: String, have_to: false, mean: '结束时间', example: '2020-01-01 12:00:00' },
                number: { type: String, have_to: false, mean: '合同号', example: 1 },
                customer_code: { type: String, have_to: false, mean: '客户合同号', example: 1 },
                concern_stuff_date: { type: Boolean, have_to: false, mean: '是否分开设置物料有效期', example: false },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                contract_id: { type: Number, mean: '合同ID', example: 1 }
            },
            func: async function (body, token) {
                let ret = { contract_id: 0 }
                let sale_company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                let buy_company = await db_opt.get_sq().models.company.findByPk(body.customer_id);
                if (buy_company && sale_company) {
                    ret = await plan_lib.make_contract(buy_company, sale_company, body.begin_time, body.end_time, body.number, body.customer_code, body.concern_stuff_date);
                    ret.contract_id = ret.id;
                }
                return ret;
            }
        },
        contract_destroy: {
            name: '销毁合同',
            description: '销毁合同',

            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let ret = { result: false };
                let sale_company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                let contract = await db_opt.get_sq().models.contract.findByPk(body.contract_id);
                if (contract && sale_company && await plan_lib.has_sale_contract_operate_permission(sale_company, contract)) {
                    await plan_lib.destroy_contract(contract.id);
                    ret.result = true;
                }
                return ret;
            },
        },
        get_contract_by_customer: {
            name: '获取客户合同',
            description: '获取客户合同',
            is_write: false,
            is_get_api: false,
            params: {
                customer_id: { type: Number, have_to: true, mean: '客户ID', example: 1 },
                supply_company_id: { type: Number, have_to: false, mean: '供货/卖方公司ID（订单物料归属公司）', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
                stuff_id: {type: Number, have_to:false, mean:'物料id', example:1}
            },
            result: common.contract_res_detail_define,
            func: async function (body, token) {
                let company = await resolve_contract_context_company(token, body.stat_context_company_id, false);
                if (!company) {
                    throw { err_msg: '无权限' };
                }
                let supply_company_id = company.id;
                if (body.supply_company_id !== undefined && body.supply_company_id !== null && body.supply_company_id !== '') {
                    const supply_id = Number(body.supply_company_id);
                    if (Number.isFinite(supply_id)) {
                        if (supply_id === company.id) {
                            supply_company_id = supply_id;
                        } else {
                            const home_company = await rbac_lib.get_company_by_token(token);
                            const user = await rbac_lib.get_user_by_token(token);
                            if (home_company && home_company.is_group && user
                                && await group_lib.user_can_use_group_member_stuff(user.id, home_company, supply_id, false)) {
                                supply_company_id = supply_id;
                            } else if (home_company && supply_id === home_company.id) {
                                supply_company_id = supply_id;
                            }
                        }
                    }
                }
                let contracts = await plan_lib.get_sale_contracts_for_buyer_and_supply_company(
                    body.customer_id,
                    supply_company_id,
                    true
                );
                contracts = await plan_lib.pick_sale_contracts_for_supply(contracts, supply_company_id,body.stuff_id);
                if (contracts.length != 1) {
                    throw { err_msg: "合同不存在" }
                }
                return contracts[0]
            },
        },
        get_stuff_for_contract: {
            name: '获取合同可选货物',
            description: '获取合同可选货物',
            is_write: false,
            is_get_api: true,
            params: {
                pageNo: { type: Number, have_to: false, mean: '页码（从0开始）', example: 0 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                stuff: {
                    type: Array, mean: '货物', explain: {
                        id: { type: Number, mean: '货物ID', example: 1 },
                        name: { type: String, mean: '货物名', example: 'A公司-煤炭' },
                        companyId: { type: Number, mean: '归属公司ID', example: 1 },
                        use_for_buy: { type: Boolean, mean: '是否采购物料', example: false },
                    }
                },
                total: { type: Number, mean: '总条数', example: 1 },
            },
            func: async function (body, token) {
                const sq = db_opt.get_sq();
                const home_company = await rbac_lib.get_company_by_token(token);
                const context_company = await resolve_contract_context_company(token, body.stat_context_company_id, false);
                if (!context_company || !home_company) {
                    return { stuff: [], total: 0 };
                }
                const scope_company = context_company;
                const user = await rbac_lib.get_user_by_token(token);
                const { company_ids, group_company } = await list_contract_selectable_stuff_company_ids(
                    home_company,
                    scope_company,
                    user
                );
                const page_no = Number(body.pageNo) || 0;
                const stuff_include = [{ model: sq.models.company }];
                const scope_company_id = Number(scope_company.id);
                let rows = [];
                let total = 0;

                if (!scope_company.is_group && page_no === 0) {
                    const scope_rows = await sq.models.stuff.findAll({
                        where: { companyId: scope_company_id },
                        include: stuff_include,
                        order: [['id', 'ASC']],
                    });
                    const normalized_company_ids = company_ids
                        .map((id) => Number(id))
                        .filter((id) => Number.isFinite(id));
                    const group_company_id = group_company ? Number(group_company.id) : null;
                    const other_company_ids = normalized_company_ids
                        .filter((id) => id !== scope_company_id);
                    const member_other_ids = other_company_ids
                        .filter((id) => group_company_id == null || id !== group_company_id);
                    const group_other_ids = group_company_id != null && other_company_ids.includes(group_company_id)
                        ? [group_company_id]
                        : [];

                    let remain = Math.max(0, STUFF_FOR_CONTRACT_PAGE_SIZE - scope_rows.length);
                    let other_rows = [];
                    let member_total = 0;
                    let group_total = 0;

                    if (remain > 0 && member_other_ids.length > 0) {
                        const member_ret = await sq.models.stuff.findAndCountAll({
                            where: { companyId: { [db_opt.Op.in]: member_other_ids } },
                            include: stuff_include,
                            order: [['companyId', 'ASC'], ['id', 'ASC']],
                            limit: remain,
                            offset: 0,
                        });
                        other_rows = other_rows.concat(member_ret.rows);
                        member_total = member_ret.count;
                        remain = Math.max(0, remain - member_ret.rows.length);
                    }
                    if (remain > 0 && group_other_ids.length > 0) {
                        const group_ret = await sq.models.stuff.findAndCountAll({
                            where: { companyId: { [db_opt.Op.in]: group_other_ids } },
                            include: stuff_include,
                            order: [['id', 'ASC']],
                            limit: remain,
                            offset: 0,
                        });
                        other_rows = other_rows.concat(group_ret.rows);
                        group_total = group_ret.count;
                    }

                    const scope_total = await sq.models.stuff.count({
                        where: { companyId: scope_company_id },
                    });
                    rows = scope_rows.concat(other_rows);
                    total = scope_total + member_total + group_total;
                } else {
                    const ret = await sq.models.stuff.findAndCountAll({
                        where: {
                            companyId: { [db_opt.Op.in]: company_ids.map((id) => Number(id)) },
                        },
                        include: stuff_include,
                        order: build_contract_stuff_order(
                            sq,
                            scope_company_id,
                            group_company && group_company.id
                        ),
                        offset: page_no * STUFF_FOR_CONTRACT_PAGE_SIZE,
                        limit: STUFF_FOR_CONTRACT_PAGE_SIZE,
                    });
                    rows = ret.rows;
                    total = ret.count;
                }

                prefix_contract_stuff_names(rows, home_company);
                return { stuff: rows, total };
            }
        },
        contract_get: {
            name: '获取合同',
            description: '获取合同',
            is_write: false,
            is_get_api: true,
            params: {
                stuff_id: { type: Number, have_to: false, mean: '货物ID', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                contracts: {
                    type: Array, mean: '合同', explain: {
                        id: { type: Number, mean: '合同ID', example: 1 },
                        sign_time: { type: String, mean: '签订时间', example: '2020-01-01 12:00:00' },
                        balance: { type: Number, mean: '余额', example: 1 },
                        begin_time: { type: String, mean: '开始时间', example: '2020-01-01 12:00:00' },
                        end_time: { type: String, mean: '结束时间', example: '2020-01-01 12:00:00' },
                        number: { type: String, mean: '合同号', example: "abc" },
                        customer_code: { type: String, mean: '客户合同号', example: "sss" },
                        concern_stuff_date: { type: Boolean, mean: '是否分开设置物料有效期', example: false },
                        expired: { type: Boolean, mean: '是否过期', example: false },
                        stuff: {
                            type: Array, mean: '货物', explain: {
                                id: { type: Number, mean: '货物ID', example: 1 },
                                name: { type: String, mean: '货物名称', example: '货物名称' },
                                contract_stuff: {
                                    type: Object, mean: '合同物料关联', explain: {
                                        start_date: { type: String, mean: '物料开始日期', example: '2026-01-01' },
                                        end_date: { type: String, mean: '物料结束日期', example: '2026-12-31' },
                                    }
                                },
                            }
                        },
                        company: {
                            type: Object, mean: '购买公司', explain: {
                                id: { type: Number, mean: '公司ID', example: 1 },
                                name: { type: String, mean: '公司名称', example: '公司名称' },
                                attachment: { type: String, mean: '附件', example: '附件' },
                            }
                        },
                        rbac_users: {
                            type: Array, mean: '授权用户', explain: {
                                id: { type: Number, mean: '用户ID', example: 1 },
                                name: { type: String, mean: '用户姓名', example: '用户姓名' },
                                phone: { type: String, mean: '用户电话', example: '用户电话' },
                            }
                        },
                        discountSchemeId: { type: Number, mean: '优惠方案ID', example: 1 },
                        discount_scheme: {
                            type: Object, mean: '优惠方案', explain: {
                                id: { type: Number, mean: '方案ID', example: 1 },
                                name: { type: String, mean: '方案名', example: '单价-1元' },
                                delta_price: { type: Number, mean: '单价调整值', example: -1 },
                            }
                        },
                        contract_stuff_prices: {
                            type: Array, mean: '合同物料特价', explain: {
                                id: { type: Number, mean: 'ID', example: 1 },
                                contractId: { type: Number, mean: '合同ID', example: 1 },
                                stuffId: { type: Number, mean: '物料ID', example: 1 },
                                unit_price: { type: Number, mean: '物料单价', example: 102.5 },
                                stuff: {
                                    type: Object, mean: '物料信息', explain: {
                                        id: { type: Number, mean: '物料ID', example: 1 },
                                        name: { type: String, mean: '物料名', example: 'LNG' },
                                    }
                                },
                            }
                        },
                        contract_stuff_schemes: {
                            type: Array, mean: '合同物料优惠方案', explain: {
                                id: { type: Number, mean: 'ID', example: 1 },
                                contractId: { type: Number, mean: '合同ID', example: 1 },
                                stuffId: { type: Number, mean: '物料ID', example: 1 },
                                discountSchemeId: { type: Number, mean: '优惠方案ID', example: 1 },
                                stuff: {
                                    type: Object, mean: '物料信息', explain: {
                                        id: { type: Number, mean: '物料ID', example: 1 },
                                        name: { type: String, mean: '物料名', example: 'LNG' },
                                    }
                                },
                                discount_scheme: {
                                    type: Object, mean: '优惠方案', explain: {
                                        id: { type: Number, mean: '方案ID', example: 1 },
                                        name: { type: String, mean: '方案名', example: '单价-1元' },
                                        delta_price: { type: Number, mean: '单价调整值', example: -1 },
                                    }
                                },
                            }
                        },
                    }
                }
            },

            func: async function (body, token) {
                let company = await resolve_contract_context_company(token, body.stat_context_company_id, false);
                const home_company = await rbac_lib.get_company_by_token(token);
                let found_ret = await plan_lib.get_all_sale_contracts(company, body.pageNo, body.stuff_id);
                prefix_contract_stuff_in_contracts(found_ret.rows, home_company);
                return {
                    contracts: found_ret.rows,
                    total: found_ret.count
                };
            }
        },
        contract_add_stuff: {
            name: '合同添加货物',
            description: '合同添加货物或维护物料有效期',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                stuff_id: { type: Number, have_to: true, mean: '货物ID', example: 1 },
                start_date: { type: String, have_to: false, mean: '物料开始日期', example: '2026-01-01' },
                end_date: { type: String, have_to: false, mean: '物料结束日期', example: '2026-12-31' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const { contract, stuff, can_operate } = await resolve_contract_stuff_operate_context(token, body);
                if (can_operate) {
                    await plan_lib.add_stuff_to_contract(stuff, contract, body.start_date, body.end_date);
                }
                return { result: can_operate };
            },
        },
        contract_del_stuff: {
            name: '合同删除货物',
            description: '合同删除货物',

            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                stuff_id: { type: Number, have_to: true, mean: '货物ID', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const { contract, stuff, can_operate } = await resolve_contract_stuff_operate_context(token, body);
                if (can_operate) {
                    await plan_lib.del_stuff_from_contract(stuff, contract);
                }
                return { result: can_operate };
            },
        },
        authorize_user: {
            name: '授权用户',
            description: '授权用户',

            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                phone: { type: String, have_to: true, mean: '用户电话', example: '用户电话' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await resolve_contract_context_company(token, body.stat_context_company_id, true);
                await plan_lib.authorize_user2contract(body.phone, body.contract_id, token);
                return { result: true };
            }
        },
        unauthorize_user: {
            name: '取消授权用户',
            description: '取消授权用户',

            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                phone: { type: String, have_to: true, mean: '用户电话', example: '用户电话' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await resolve_contract_context_company(token, body.stat_context_company_id, true);
                await plan_lib.unauthorize_user2contract(body.phone, body.contract_id, token);
                return { result: true };
            }
        },
        discount_scheme_list: {
            name: '优惠方案列表',
            description: '按当前销售主体获取优惠方案',
            is_write: false,
            is_get_api: true,
            params: {
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                schemes: {
                    type: Array, mean: '优惠方案', explain: {
                        id: { type: Number, mean: '方案ID', example: 1 },
                        name: { type: String, mean: '方案名', example: '单价-1元' },
                        delta_price: { type: Number, mean: '单价调整值', example: -1 },
                    }
                }
            },
            func: async function (body, token) {
                const sq = db_opt.get_sq();
                const company = await resolve_contract_context_company(token, body.stat_context_company_id, false);
                const owner_company_id = company.parentGroupCompanyId || company.id;
                const schemes = await sq.models.contract_discount_scheme.findAll({
                    where: { companyId: owner_company_id },
                    order: [['id', 'DESC']],
                });
                return { schemes };
            },
        },
        discount_scheme_upsert: {
            name: '保存优惠方案',
            description: '新增或编辑优惠方案',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: false, mean: '方案ID', example: 1 },
                name: { type: String, have_to: true, mean: '方案名称', example: '单价-1元' },
                delta_price: { type: Number, have_to: true, mean: '单价调整值', example: -1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const sq = db_opt.get_sq();
                const company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                const owner_company_id = company.parentGroupCompanyId || company.id;
                const payload = {
                    name: body.name,
                    delta_price: normalize_price(body.delta_price),
                    companyId: owner_company_id,
                };
                if (body.id) {
                    const item = await sq.models.contract_discount_scheme.findByPk(body.id);
                    if (!item || item.companyId !== owner_company_id) {
                        throw { err_msg: '无权限' };
                    }
                    item.name = payload.name;
                    item.delta_price = payload.delta_price;
                    await item.save();
                } else {
                    await sq.models.contract_discount_scheme.create(payload);
                }
                return { result: true };
            },
        },
        discount_scheme_delete: {
            name: '删除优惠方案',
            description: '删除优惠方案',
            is_write: true,
            is_get_api: false,
            params: {
                id: { type: Number, have_to: true, mean: '方案ID', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const sq = db_opt.get_sq();
                const company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                const owner_company_id = company.parentGroupCompanyId || company.id;
                const item = await sq.models.contract_discount_scheme.findByPk(body.id);
                if (!item || item.companyId !== owner_company_id) {
                    throw { err_msg: '无权限' };
                }
                await sq.models.contract.update({ discountSchemeId: null }, { where: { discountSchemeId: item.id } });
                await sq.models.contract_stuff_scheme.destroy({ where: { discountSchemeId: item.id } });
                await item.destroy();
                return { result: true };
            },
        },
        contract_set_discount_scheme: {
            name: '设置合同优惠方案',
            description: '指定合同应用的优惠方案',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                stuff_id: { type: Number, have_to: false, mean: '优惠物料ID，不传则应用于合同全部关联物料', example: 1 },
                scheme_id: { type: Number, have_to: false, mean: '优惠方案ID，空表示取消', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const sq = db_opt.get_sq();
                const company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                const owner_company_id = company.parentGroupCompanyId || company.id;
                const contract = await sq.models.contract.findByPk(body.contract_id);
                if (!contract || !(await plan_lib.has_sale_contract_operate_permission(company, contract))) {
                    throw { err_msg: '无权限' };
                }
                const upsert_stuff_scheme = async function (stuff_id, scheme_id) {
                    const where = { contractId: contract.id, stuffId: stuff_id };
                    const exist_row = await sq.models.contract_stuff_scheme.findOne({ where });
                    if (!scheme_id) {
                        if (exist_row) {
                            await exist_row.destroy();
                        }
                        return;
                    }
                    const scheme = await sq.models.contract_discount_scheme.findByPk(scheme_id);
                    if (!scheme || scheme.companyId !== owner_company_id) {
                        throw { err_msg: '优惠方案不存在' };
                    }
                    if (exist_row) {
                        exist_row.discountSchemeId = scheme.id;
                        await exist_row.save();
                    } else {
                        await sq.models.contract_stuff_scheme.create({
                            ...where,
                            discountSchemeId: scheme.id,
                        });
                    }
                };
                if (body.stuff_id) {
                    const { stuff, can_operate } = await resolve_contract_stuff_operate_context(token, body);
                    if (!can_operate || !stuff) {
                        throw { err_msg: '无权限' };
                    }
                    if (!(await contract.hasStuff(stuff))) {
                        throw { err_msg: '该合同未关联此物料' };
                    }
                    await upsert_stuff_scheme(stuff.id, body.scheme_id || null);
                } else {
                    const stuff_list = await contract.getStuff();
                    if (!body.scheme_id) {
                        await sq.models.contract_stuff_scheme.destroy({ where: { contractId: contract.id } });
                    } else {
                        for (let i = 0; i < stuff_list.length; i++) {
                            await upsert_stuff_scheme(stuff_list[i].id, body.scheme_id);
                        }
                    }
                    contract.discountSchemeId = null;
                    await contract.save();
                }
                return { result: true };
            },
        },
        contract_set_stuff_price: {
            name: '设置合同物料单价',
            description: '直接设置合同某物料的单价',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                stuff_id: { type: Number, have_to: true, mean: '货物ID', example: 1 },
                unit_price: { type: Number, have_to: false, mean: '物料单价，空表示取消', example: 102.5 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                const sq = db_opt.get_sq();
                const home_company = await rbac_lib.get_company_by_token(token);
                const stuff_preview = await sq.models.stuff.findByPk(body.stuff_id);
                const stuff_company = stuff_preview ? await stuff_preview.getCompany() : null;
                if (home_company && home_company.is_group && stuff_company
                    && stuff_company.parentGroupCompanyId === home_company.id
                    && stuff_company.id !== home_company.id
                    && (body.stat_context_company_id === undefined
                        || body.stat_context_company_id === null
                        || body.stat_context_company_id === '')) {
                    throw { err_msg: '无权限' };
                }
                const { contract, stuff, can_operate } = await resolve_contract_stuff_operate_context(token, body);
                if (!can_operate || !contract || !stuff) {
                    throw { err_msg: '无权限' };
                }
                if (!(await contract.hasStuff(stuff))) {
                    throw { err_msg: '该合同未关联此物料' };
                }
                const where = { contractId: contract.id, stuffId: stuff.id };
                const exist_row = await sq.models.contract_stuff_price.findOne({ where });
                if (body.unit_price === undefined || body.unit_price === null || body.unit_price === '') {
                    if (exist_row) {
                        await exist_row.destroy();
                    }
                } else {
                    const unit_price = normalize_price(body.unit_price);
                    if (exist_row) {
                        exist_row.unit_price = unit_price;
                        await exist_row.save();
                    } else {
                        await sq.models.contract_stuff_price.create({ ...where, unit_price });
                    }
                }
                return { result: true };
            },
        },
        export_plans: common.export_plans(async function (body, token) {
            let plans = await plan_lib.filter_plan4manager(body, token);
            return await plan_lib.make_file_by_plans(plans, body.columns, token);
        }),
        export_exe_rate: {
            name: '导出执行率',
            description: '导出执行率',
            is_write: false,
            is_get_api: false,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01 12:00:00' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01 12:00:00' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                return await common.do_export_later(token, '执行率导出', async () => {
                    return await plan_lib.make_exe_rate_file(body, token);
                })
            }
        },
        export_sale_summary: {
            name: '导出销售汇总表',
            description: '导出销售汇总表',
            is_write: false,
            is_get_api: false,
            need_rbac: true,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01 12:00:00' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01 12:00:00' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                return await common.do_export_later(token, '销售汇总表', async () => {
                    return await plan_lib.make_sale_summary_file(body, token);
                })
            }
        },
        export_customer_statement: {
            name: '导出客户对账单',
            description: '导出客户对账单',
            is_write: false,
            is_get_api: false,
            need_rbac: true,
            params: {
                start_time: { type: String, have_to: true, mean: '开始时间', example: '2020-01-01 12:00:00' },
                end_time: { type: String, have_to: true, mean: '结束时间', example: '2020-01-01 12:00:00' },
                company_id: { type: Number, have_to: true, mean: '客户ID', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                return await common.do_export_later(token, '客户对账单', async () => {
                    return await plan_lib.make_customer_statement_file(body, token);
                })
            }
        },
        get_count_by_customer: {
            name: '获取客户订单数量',
            description: '获取客户订单数量',
            is_write: false,
            is_get_api: false,
            params: {
                day_offset: { type: Number, have_to: false, mean: '偏移天数', example: 1 },
                base_day: { type: String, have_to: false, mean: '基准日期，格式yyyy-MM-dd', example: '2020-01-01' },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团首页切换统计主体公司id', example: 1 },
            },
            result: {
                statistic: {
                    type: Array, mean: '统计', explain: {
                        company: {
                            type: Object, mean: '公司', explain: {
                                name: { type: String, mean: '公司名称', example: '公司名称' },
                            }
                        },
                        confirm_count: { type: Number, mean: '确认订单数量', example: 1 },
                        finish_count: { type: Number, mean: '完成订单数量', example: 1 },
                        cancel_count: { type: Number, mean: '取消订单数量', example: 1 },
                    }
                },
                total_confirm_count:{type: Number, mean: '确认订单总数量', example: 1},
                total_finish_count:{type: Number, mean: '完成订单总数量', example: 1},
                total_cancel_count:{type: Number, mean: '取消订单总数量', example: 1},
            },
            func: async function (body, token) {
                let ret = [];
                let company = await group_lib.resolve_stat_company(token, body.stat_context_company_id);
                let day_offset = 0;
                if (body.day_offset) {
                    day_offset = body.day_offset;
                }
                let base_moment = moment();
                if (body.base_day) {
                    base_moment = moment(body.base_day, 'YYYY-MM-DD');
                }
                let plan_time = base_moment.add(day_offset, 'days').format('YYYY-MM-DD');
                let stuff = await company.getStuff({ where: { use_for_buy: false } });
                let stuff_ids = stuff.map((item) => item.id);
                let condition = {
                    plan_time: plan_time,
                    stuffId: { [db_opt.Op.in]: stuff_ids },
                    is_buy: false,
                };
                const count_by_chart_status = async (customer_id, status) => {
                    let where = plan_lib.make_plan_where_condition({
                        start_time: plan_time,
                        end_time: plan_time,
                        status: status,
                        hide_manual_close: true,
                        only_count: true,
                        company_id: customer_id,
                    }, false);
                    where[db_opt.Op.and].push({
                        stuffId: { [db_opt.Op.in]: stuff_ids },
                    });
                    return await db_opt.get_sq().models.plan.count({ where });
                };
                let plans = await db_opt.get_sq().models.plan.findAll({
                    where: condition,
                    attributes: ['companyId'],
                    group: 'companyId'
                });
                for (let index = 0; index < plans.length; index++) {
                    const element = plans[index];
                    let customer = await db_opt.get_sq().models.company.findByPk(element.companyId);
                    let status1_count = await count_by_chart_status(customer.id, 1);
                    let status2_count = await count_by_chart_status(customer.id, 2);
                    let status3_count = await count_by_chart_status(customer.id, 3);
                    let cancel_count = await db_opt.get_sq().models.plan.count({
                        where: {
                            ...condition,
                            companyId: customer.id,
                            status: 3,
                            manual_close: true,
                        },
                    });
                    ret.push({
                        company: customer,
                        confirm_count: status1_count + status2_count + status3_count,
                        finish_count: status3_count,
                        cancel_count: cancel_count,
                    })
                }
                let total_confirm_count = 0;
                let total_finish_count = 0;
                let total_cancel_count = 0;
                for (let i = 0; i < ret.length; i++) {
                    total_confirm_count += ret[i].confirm_count;
                    total_finish_count += ret[i].finish_count;
                    total_cancel_count += ret[i].cancel_count;
                }
                return {
                    statistic: ret,
                    total_confirm_count: total_confirm_count,
                    total_finish_count: total_finish_count,
                    total_cancel_count: total_cancel_count,
                };
            },
        },
        set_fapiao_delivered: {
            name: '设置发票开具状态',
            description: '设置发票开具状态',
            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                delivered: { type: Boolean, have_to: true, mean: '是否开具', example: true }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                await plan_lib.set_fapiao_delivered(body.plan_id, token, body.delivered);
            }
        },
        set_price_change_profile: {
            name: '设置价格变动偏好',
            description: '设置价格变动偏好',
            is_write: true,
            is_get_api: false,
            params: {
                default_impact_plan: { type: Boolean, have_to: true, mean: '默认影响计划', example: true },
                hide_impact_selector: { type: Boolean, have_to: true, mean: '隐藏影响选择器', example: true },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                company.price_impact_plan = body.default_impact_plan;
                company.hide_impact_selector = body.hide_impact_selector;
                await company.save();
                return { result: true };
            }
        },
        get_price_change_profile: {
            name: '获取价格变动偏好',
            description: '获取价格变动偏好',
            is_write: false,
            is_get_api: false,
            params: {},
            result: {
                default_impact_plan: { type: Boolean, mean: '默认影响计划', example: true },
                hide_impact_selector: { type: Boolean, mean: '隐藏影响选择器', example: true },
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                return {
                    default_impact_plan: company.price_impact_plan,
                    hide_impact_selector: company.hide_impact_selector,
                }
            }
        },
        add_delegate_contract: {
            name: '添加代销合同',
            description: '添加代销合同',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                delegate_id: { type: Number, have_to: true, mean: '代理ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                let contract = await db_opt.get_sq().models.contract.findByPk(body.contract_id);
                let delegate = await db_opt.get_sq().models.delegate.findByPk(body.delegate_id);
                if (contract && delegate && company && await company.hasSale_contract(contract)) {
                    if (await delegate.hasContract(contract)) {
                        throw { err_msg: '已经添加过了' }
                    }
                    await delegate.addContract(contract);
                    ret.result = true;
                }
                return ret;
            }
        },
        del_delegate_contract: {
            name: '删除代销合同',
            description: '删除代销合同',
            is_write: true,
            is_get_api: false,
            params: {
                contract_id: { type: Number, have_to: true, mean: '合同ID', example: 1 },
                delegate_id: { type: Number, have_to: true, mean: '代理ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                let contract = await db_opt.get_sq().models.contract.findByPk(body.contract_id);
                let delegate = await db_opt.get_sq().models.delegate.findByPk(body.delegate_id);
                if (contract && delegate && company && await company.hasSale_contract(contract)) {
                    if (!await delegate.hasContract(contract)) {
                        throw { err_msg: '没有添加过' }
                    }
                    await delegate.removeContract(contract);
                    ret.result = true;
                }
                return ret;
            }
        },
        change_plan_delegate: {
            name: '修改订单代理',
            description: '修改订单代理',
            is_write: true,
            is_get_api: false,
            params: {
                delegate_id: { type: Number, have_to: false, mean: '代理ID', example: 1 },
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let ret = { result: false };
                let company = await rbac_lib.get_company_by_token(token);
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (plan.stuff.company.id == company.id) {
                    let delegate = await db_opt.get_sq().models.delegate.findByPk(body.delegate_id);
                    if (delegate) {
                        await plan.setDelegate(delegate);
                    }
                    else {
                        await plan.setDelegate(null);
                    }
                    let last_archive = await plan.getArchive_plan();
                    if (last_archive) {
                        await last_archive.destroy();
                        plan = await util_lib.get_single_plan_by_id(body.plan_id);
                        let content = plan.toJSON();
                        await plan.createArchive_plan({ content: JSON.stringify(content) });
                    }

                    ret.result = true;
                }
                else {
                    throw { err_msg: '没有权限' }
                }

                return ret;
            }
        },
        batch_checkout: {
            name: '批量结算',
            description: '批量结算',
            is_write: true,
            is_get_api: false,
            params: {
                stuff_id: { type: Number, have_to: true, mean: '货物ID', example: 1 },
                stat_context_company_id: { type: Number, have_to: false, mean: '集团场景操作主体公司id', example: 1 },
            },
            result: {
                order_count: { type: Number, mean: '影响订单数', example: 10 }
            },
            func: async function (body, token) {
                let ret = { order_count: 0 };
                let sq = db_opt.get_sq();
                let company = await resolve_contract_context_company(token, body.stat_context_company_id, true);
                const home_company = await rbac_lib.get_company_by_token(token);
                const user = await rbac_lib.get_user_by_token(token);
                let stuff = await sq.models.stuff.findByPk(body.stuff_id);
                let can_checkout = !!(company && stuff && company.id == stuff.companyId);
                if (!can_checkout && company && home_company && user && home_company.is_group === true) {
                    const stuff_company = await stuff.getCompany();
                    can_checkout = !!(stuff_company
                        && stuff_company.parentGroupCompanyId === home_company.id
                        && await group_lib.user_can_use_group_member_stuff(user.id, home_company, stuff_company.id, true));
                }
                if (can_checkout) {
                    let cond = {
                        status: 2,
                        is_buy: false,
                        count: {
                            [db_opt.Op.gt]: 0
                        },
                        checkout_delay: true,
                        stuffId: body.stuff_id,
                    };
                    let plans = await sq.models.plan.findAll({
                        where: cond,
                    });
                    await sq.transaction(async (t) => {
                        for (let index = 0; index < plans.length; index++) {
                            const element = plans[index];
                            await plan_lib.checkout_plan(element.id, token);
                        }
                        ret.order_count = plans.length;
                    });
                }

                return ret;
            }
        },
        set_extra_info:{
            name: '设置额外信息',
            description: '设置额外信息',
            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                extra_info_config_id: { type: Number, have_to: true, mean: '额外信息配置ID', example: 1 },
                extra_info: { type: String, have_to: true, mean: '额外信息', example: '额外信息' },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (plan && company && plan.stuff.companyId == company.id) {
                    await plan_lib.set_extrac_info_content(plan.id, body.extra_info_config_id, body.extra_info);
                }
                return { result: true };
            }
        },
        dispatch:{
            name: '分劈计划',
            description: '分劈计划',
            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
                dispatch_config_id: { type: Number, have_to: true, mean: '分劈配置ID', example: 1 }
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (plan && company && plan.stuff.companyId == company.id) {
                    if (plan.status == 3) {
                        throw { err_msg: '已关闭计划不能分劈' };
                    }
                    let sq = db_opt.get_sq();
                    let dispatch_config = await sq.models.dispatch_config.findByPk(body.dispatch_config_id);
                    if (dispatch_config)
                    {
                        if (dispatch_config.stuffId != plan.stuffId) {
                            throw { err_msg: '分劈配置与计划物料不匹配' };
                        }
                        await plan.setDispatch_config(dispatch_config);
                        await plan_lib.record_plan_history(plan, user.name, `分劈为${dispatch_config.ticket_title}`)
                    }
                    else
                    {
                        await plan.setDispatch_config(null);
                        await plan_lib.record_plan_history(plan, user.name, `取消分劈`)
                    }
                }
                return { result: true };
            }
        },
        cancel_dispatch: {
            name: '取消分劈',
            description: '取消计划的分劈配置',
            is_write: true,
            is_get_api: false,
            params: {
                plan_id: { type: Number, have_to: true, mean: '计划ID', example: 1 },
            },
            result: {
                result: { type: Boolean, mean: '结果', example: true }
            },
            func: async function (body, token) {
                let company = await rbac_lib.get_company_by_token(token);
                let user = await rbac_lib.get_user_by_token(token);
                let plan = await util_lib.get_single_plan_by_id(body.plan_id);
                if (plan && company && plan.stuff.companyId == company.id) {
                    if (plan.status == 3) {
                        throw { err_msg: '已关闭计划不能取消分劈' };
                    }
                    if (!plan.dispatch_config) {
                        throw { err_msg: '计划尚未分劈' };
                    }
                    await plan.setDispatch_config(null);
                    await plan_lib.record_plan_history(plan, user.name, '取消分劈');
                }
                return { result: true };
            }
        },
    },
}