const db_opt = require('../db_opt');
const moment = require('moment');
const rbac_lib = require('./rbac_lib');
const wx_api_util = require('./wx_api_util');
const { hook_plan } = require('./hook_lib');
const field_lib = require('./field_lib');
const ExcelJS = require('exceljs');
const uuid = require('uuid');
const util_lib = require('./util_lib');
const sc_lib = require('./sc_lib');
const fc_lib = require('./fc_lib');
const group_lib = require('./group_lib');
const { Mutex } = require('async-mutex');
const mutex = new Mutex();
const king_dee_start_lib = require('./king_dee_start_lib');
const { Sequelize } = require('sequelize');
const all_plugin = require('../plugin/all_plugin');
const trade_lib = require('./trade_lib');
const g_verify_pay_company_set = new Set();
const g_verify_pay_pending_map = new Map();
const g_vpcs_mutex = new Mutex();
const regStrReplace = /[\t\s]/g;

function clean_plan_str(value, upperCase = false) {
    if (value == null || value === '') {
        return value;
    }
    const cleaned = String(value).replaceAll(regStrReplace, '');
    return upperCase ? cleaned.toUpperCase() : cleaned;
}

function plan_matches_authorized_counterparty(plan, authorized_ids) {
    return (plan.companyId && authorized_ids.includes(plan.companyId))
        || authorized_ids.includes(plan.stuff?.company?.id);
}

function create_api_error(message) {
    const error = new Error(message);
    error.err_msg = message;
    return error;
}

const orderUpdateStrFields = [
    ['main_vehicle_plate', true],
    ['behind_vehicle_plate', true],
    ['driver_name', true],
    ['driver_phone', true],
    ['trans_company_name', false],
    ['comment', false],
];

function sanitize_order_update_body(body) {
    for (const [key, upperCase] of orderUpdateStrFields) {
        if (body[key]) {
            body[key] = clean_plan_str(body[key], upperCase);
        }
    }
    return body;
}

function is_manual_recharge_history(history) {
    const delta = Number(history.cash_increased) || 0;
    if (delta === 0) {
        return false;
    }
    if ((history.operator || '') === '系统') {
        return false;
    }
    if ((history.comment || '').indexOf('出货扣除') >= 0) {
        return false;
    }
    return true;
}

function parse_history_time_with_fallback(raw_time) {
    const time_str = String(raw_time || '').trim();
    if (!time_str) {
        return {
            valid: false,
            time_str: '',
            date_key: '',
            moment_time: null,
        };
    }
    const moment_time = moment(time_str);
    return {
        valid: moment_time.isValid(),
        time_str,
        date_key: time_str.slice(0, 10),
        moment_time,
    };
}

module.exports = {
    clean_plan_str,
    sanitize_order_update_body,
    close_a_plan: async function (plan, token, t = null) {
        plan.status = 3;
        plan.arrears = 0;
        if (t) {
            await plan.save({ transaction: t });
        } else {
            await plan.save();
        }
        await this.rp_history_checkout(plan, (await rbac_lib.get_user_by_token(token)).name);
        if (!plan.is_buy) {
            await this.plan_cost(plan);
        }
        if (plan.is_repeat) {
            await this.dup_plan(plan, token, t);
        }
        await hook_plan('deliver_plan', plan);
        await trade_lib.finish_linked_trade_order(plan, t);
        this.verify_pay_against_same_company(plan.company.id);
    },
    create_buy_plan: async function (body, buy_company, user, options = {}) {
        const sq = db_opt.get_sq();
        const transaction = options.transaction;
        const query_options = transaction ? { transaction } : {};
        const stuff = await sq.models.stuff.findByPk(body.stuff_id, query_options);
        if (!stuff) {
            throw { err_msg: '货物不存在' };
        }
        const sale_company = await stuff.getCompany(query_options);
        if (!sale_company) {
            throw { err_msg: '销售公司不存在' };
        }
        if (await this.is_in_blacklist(sale_company.id, body.driver_id, body.main_vehicle_id, body.behind_vehicle_id)) {
            throw { err_msg: '创建计划失败，司机或车辆已被列入黑名单' };
        }
        const driver = await sq.models.driver.findByPk(body.driver_id, query_options);
        const main_vehicle = await sq.models.vehicle.findByPk(body.main_vehicle_id, query_options);
        const behind_vehicle = await sq.models.vehicle.findByPk(body.behind_vehicle_id, query_options);
        if (!buy_company || !driver || !main_vehicle || !behind_vehicle || !user) {
            throw { err_msg: '创建计划失败' };
        }
        const new_plan = await sq.models.plan.create({
            plan_time: body.plan_time,
            comment: body.comment,
            use_for: body.use_for,
            drop_address: body.drop_address,
        }, query_options);
        await new_plan.setStuff(stuff, query_options);
        await new_plan.setCompany(buy_company, query_options);
        await new_plan.setDriver(driver, query_options);
        await new_plan.setMain_vehicle(main_vehicle, query_options);
        await new_plan.setBehind_vehicle(behind_vehicle, query_options);
        await new_plan.setRbac_user(user, query_options);
        await this.rp_history_create(new_plan, user.name, query_options);
        new_plan.unit_price = stuff.price;
        const contracts = await this.pick_sale_contracts_for_supply(
            await this.get_sale_contracts_for_buyer_and_supply_company(buy_company.id, sale_company.id, false, transaction),
            sale_company.id,
            stuff.id,
        );
        if (contracts.length === 1) {
            new_plan.unit_price = await this.get_contract_effective_unit_price(contracts[0], stuff, new_plan.unit_price);
        }
        new_plan.status = 0;
        new_plan.trans_company_name = body.trans_company_name;
        if (options.bidding_item) {
            await new_plan.setBidding_item(options.bidding_item, query_options);
            new_plan.unit_price = options.bidding_item.price;
            new_plan.from_bidding = true;
        }
        await new_plan.save(query_options);
        return await util_lib.get_single_plan_by_id(new_plan.id, transaction);
    },
    after_buy_plan_created: async function (plan, token) {
        this.mark_dup_info(plan.id);
        wx_api_util.send_plan_status_msg(plan);
        if (plan.stuff.use_for_buy && plan.stuff.auto_confirm_order) {
            await this.confirm_single_plan(plan.id, token, true);
        }
    },
    fetch_vehicle: async function (_plate, _is_behind) {
        let sq = db_opt.get_sq();
        let vehicle_found = await sq.models.vehicle.findOrCreate({ where: { plate: _plate }, defaults: { is_behind: _is_behind } });
        return vehicle_found[0].toJSON();
    },
    fetch_driver: async function (_name, _phone, _id_card) {
        let sq = db_opt.get_sq();
        let driver_found = await sq.models.driver.findOrCreate({ where: { phone: _phone }, defaults: { name: _name, id_card: _id_card } });
        return driver_found[0];
    },
    fetch_stuff: async function (_name, _comment, _company, _expect_count, use_for_buy, close_time, delay_days, concern_fapiao, stuff_code, close_today, auto_confirm_order, stuff_id) {
        let sq = db_opt.get_sq();
        if (use_for_buy == undefined) {
            use_for_buy = false;
        }
        if (!use_for_buy) {
            auto_confirm_order = false;
        } else if (auto_confirm_order == undefined) {
            auto_confirm_order = false;
        }
        let stuff_found = [];
        if (stuff_id !== undefined) {
            stuff_found = await _company.getStuff({ where: { id: stuff_id } });
        } else {
            stuff_found = await _company.getStuff({ where: { name: _name, use_for_buy: use_for_buy } });
            if (stuff_found.length != 1) {
                stuff_found = await sq.models.stuff.create({ name: _name, comment: _comment, expect_count: _expect_count, use_for_buy: use_for_buy });
                await _company.addStuff(stuff_found);
            }
            stuff_found = await _company.getStuff({ where: { name: _name, use_for_buy: use_for_buy } });
        }
        let ret = {};
        if (stuff_found.length == 1) {
            stuff_found[0].comment = _comment;
            stuff_found[0].expect_count = _expect_count;
            stuff_found[0].use_for_buy = use_for_buy;
            stuff_found[0].close_time = close_time;
            stuff_found[0].delay_days = delay_days;
            stuff_found[0].concern_fapiao = concern_fapiao;
            stuff_found[0].stuff_code = stuff_code;
            stuff_found[0].close_today = close_today;
            stuff_found[0].auto_confirm_order = auto_confirm_order;
            await stuff_found[0].save();
            ret = stuff_found[0].toJSON();
        }
        else {
            throw { err_msg: '未找到货物' };
        }
        return ret;
    },
    get_stuff_need_buy: async function (_sale_company, pageNo) {
        let sq = db_opt.get_sq();
        let ret = await sq.models.stuff.findAndCountAll({
            where: {
                [db_opt.Op.and]: [
                    {
                        use_for_buy: true,
                    },
                    sq.literal(`(select count(*) from company where id = stuff.companyId AND (buy_config_hard = 0 OR (select count(*) from contract_stuff where stuffId = stuff.id AND contractId = (select id from contract where saleCompanyId = ${_sale_company.id} AND buyCompanyId = stuff.companyId AND deletedAt is Null)) = 1)) = 1`),
                ],
            },
            offset: pageNo * 20,
            limit: 20,
            order: [
                ['companyId', 'ASC'],
                ['id', 'ASC'],
            ],
            include: [
                {
                    model: sq.models.company,
                    required: true,
                    include: [
                        {
                            model: sq.models.contract,
                            where: {
                                saleCompanyId: _sale_company.id
                            },
                            required: true,
                            as: 'buy_contracts',
                        },
                    ]
                },
            ]
        });
        return ret;
    },
    get_stuff_on_sale: async function (_buy_company, pageNo) {
        let sq = db_opt.get_sq();
        const sale_owner_company_sql = `COALESCE((
                SELECT pg.id
                FROM company sc
                INNER JOIN company pg ON pg.id = sc.parentGroupCompanyId
                WHERE sc.id = stuff.companyId
                  AND pg.is_group = 1
                LIMIT 1
            ), stuff.companyId)`;
        return await sq.models.stuff.findAndCountAll({
            where: {
                use_for_buy: false,
                [db_opt.Op.and]: [
                    sq.literal(`EXISTS (
                        SELECT 1 FROM contract c
                        WHERE c.deletedAt IS NULL
                          AND c.buyCompanyId = ${_buy_company.id}
                          AND c.saleCompanyId IN (${sale_owner_company_sql}, stuff.companyId)
                          AND EXISTS (
                              SELECT 1 FROM contract_stuff cs
                              WHERE cs.stuffId = stuff.id AND cs.contractId = c.id
                          )
                    )`)
                ]
            },
            offset: pageNo * 20,
            limit: 20,
            order: [
                ['companyId', 'ASC'],
                ['id', 'ASC'],
            ],
            include: [
                { model: sq.models.company, },
            ]
        });
    },
    make_contract: async function (_buy_company, _sale_company, being_time, end_time, number, customer_code, concern_stuff_date) {
        let sq = db_opt.get_sq();
        let exist_contract = await _buy_company.getBuy_contracts({ where: { saleCompanyId: _sale_company.id } });
        if (exist_contract.length != 0) {
            throw { err_msg: '合同已存在' };
        }
        let new_contract = await sq.models.contract.create({
            sign_time: moment().format('YYYY-MM-DD HH:mm:ss'),
            balance: 0,
            begin_time: being_time,
            end_time: end_time,
            number: number,
            customer_code: customer_code,
            concern_stuff_date: concern_stuff_date === true,
        });
        await new_contract.setBuy_company(_buy_company);
        await new_contract.setSale_company(_sale_company);
        return new_contract.toJSON();
    },
    destroy_contract: async function (_contract_id) {
        let sq = db_opt.get_sq();
        let contract = await sq.models.contract.findByPk(_contract_id);
        await contract.removeStuff();
        await contract.destroy();
    },
    update_contract: async function (contract_id, being_time, end_time, number, customer_code, concern_stuff_date) {
        let sq = db_opt.get_sq();
        let contract = await sq.models.contract.findByPk(contract_id);
        contract.begin_time = being_time;
        contract.end_time = end_time;
        contract.number = number;
        contract.customer_code = customer_code;
        if (concern_stuff_date === true || concern_stuff_date === false) {
            contract.concern_stuff_date = concern_stuff_date;
        }
        await contract.save();
    },
    add_stuff_to_contract: async function (_stuff, _contract, _start_date, _end_date) {
        const start_date = _start_date || null;
        const end_date = _end_date || null;
        if (_contract.concern_stuff_date && (!start_date || !end_date)) {
            throw { err_msg: '合同已启用物料独立有效期，请完整设置起止日期' };
        }
        if ((start_date && !end_date) || (!start_date && end_date)) {
            throw { err_msg: '请完整设置物料起止日期' };
        }
        if (start_date && (!moment(start_date, 'YYYY-MM-DD', true).isValid() || !moment(end_date, 'YYYY-MM-DD', true).isValid())) {
            throw { err_msg: '物料起止日期格式应为YYYY-MM-DD' };
        }
        if (start_date && start_date > end_date) {
            throw { err_msg: '物料开始日期不能晚于结束日期' };
        }
        let exist_stuffs = await _contract.getStuff({ where: { id: _stuff.id } });
        if (exist_stuffs.length == 0) {
            await _contract.addStuff(_stuff, { through: { start_date, end_date } });
        } else if (_start_date !== undefined || _end_date !== undefined) {
            await db_opt.get_sq().models.contract_stuff.update({ start_date, end_date }, {
                where: {
                    contractId: _contract.id,
                    stuffId: _stuff.id,
                },
            });
        }
    },
    del_stuff_from_contract: async function (_stuff, _contract) {
        let exist_stuffs = await _contract.getStuff({ where: { id: _stuff.id } });
        if (exist_stuffs.length == 1) {
            await _contract.removeStuff(_stuff);
        }
    },
    get_sale_contract_owner_company_id: async function (sale_company_id, transaction = null) {
        const sq = db_opt.get_sq();
        const sale_company = await sq.models.company.findByPk(sale_company_id, {
            ...(transaction && { transaction })
        });
        if (!sale_company) {
            return null;
        }
        if (!sale_company.parentGroupCompanyId) {
            return sale_company.id;
        }
        const parent_company = await sq.models.company.findByPk(sale_company.parentGroupCompanyId, {
            ...(transaction && { transaction })
        });
        if (parent_company && parent_company.is_group === true) {
            return parent_company.id;
        }
        return sale_company.id;
    },
    get_sale_contracts_for_buyer_and_supply_company: async function (buy_company_id, supply_company_id, include_users = false, transaction = null) {
        const sq = db_opt.get_sq();
        const owner_company_id = await this.get_sale_contract_owner_company_id(supply_company_id, transaction);
        const sale_company_ids = [];
        if (owner_company_id) {
            sale_company_ids.push(owner_company_id);
        }
        const supply_id = Number(supply_company_id);
        if (Number.isFinite(supply_id) && supply_id > 0 && !sale_company_ids.includes(supply_id)) {
            sale_company_ids.push(supply_id);
        }
        if (sale_company_ids.length === 0) {
            return [];
        }
        const query_opt = {
            where: {
                saleCompanyId: sale_company_ids.length === 1
                    ? sale_company_ids[0]
                    : { [db_opt.Op.in]: sale_company_ids },
                buyCompanyId: buy_company_id
            },
            ...(transaction && { transaction })
        };
        if (include_users) {
            query_opt.include = [sq.models.rbac_user];
        }
        return await sq.models.contract.findAll(query_opt);
    },
    pick_sale_contracts_for_supply: async function (contracts, supply_company_id, stuff_id = undefined) {
        if (!contracts || contracts.length <= 1) {
            return contracts || [];
        }
        const supply_id = Number(supply_company_id);
        if (!Number.isFinite(supply_id)) {
            return contracts;
        }
        if (stuff_id) {
            const sq = db_opt.get_sq();
            let stuff = await sq.models.stuff.findByPk(stuff_id, {
                include: [
                    { model: sq.models.contract }
                ]
            });
            if (stuff.contracts.hasOwnProperty('length') && stuff.contracts.length > 0) {
                const contract_ids = stuff.contracts.map(c => c.id);
                contracts = contracts.filter(c => contract_ids.includes(c.id));
            }
        }
        const preferred = contracts.filter((c) => c.saleCompanyId === supply_id);
        let ret = preferred.length > 0 ? preferred : contracts;

        return ret;
    },
    has_sale_contract_operate_permission: async function (company, contract) {
        if (!company || !contract) {
            return false;
        }
        if (await company.hasSale_contract(contract)) {
            return true;
        }
        if (company.is_group && contract.saleCompanyId && contract.saleCompanyId !== company.id) {
            const sq = db_opt.get_sq();
            const sale_company = await sq.models.company.findByPk(contract.saleCompanyId);
            if (sale_company && sale_company.parentGroupCompanyId === company.id) {
                return true;
            }
        }
        if (company.parentGroupCompanyId) {
            const sq = db_opt.get_sq();
            const owner = await sq.models.company.findByPk(company.parentGroupCompanyId);
            if (owner && await owner.hasSale_contract(contract)) {
                return true;
            }
        }
        return false;
    },
    has_contract_operate_permission: async function (company, contract) {
        if (!company || !contract) {
            return false;
        }
        if (await this.has_sale_contract_operate_permission(company, contract)) {
            return true;
        }
        return await company.hasBuy_contract(contract);
    },
    resolve_sale_contract_context_company: async function (token, stat_context_company_id, need_write = false) {
        const sq = db_opt.get_sq();
        const home_company = await rbac_lib.get_company_by_token(token);
        if (!home_company) {
            throw { err_msg: '无权限' };
        }
        if (stat_context_company_id === undefined || stat_context_company_id === null || stat_context_company_id === '') {
            return home_company;
        }
        const context_id = Number(stat_context_company_id);
        // 公司 id 从 1 起；0 只可能是前端 Number(null) 误传，按未传处理
        if (!Number.isFinite(context_id) || context_id <= 0 || context_id === home_company.id) {
            return home_company;
        }
        if (!home_company.is_group) {
            throw { err_msg: '无权限' };
        }
        const user = await rbac_lib.get_user_by_token(token);
        const member_company = await sq.models.company.findByPk(context_id);
        if (!user || !member_company || member_company.parentGroupCompanyId !== home_company.id) {
            throw { err_msg: '无权限' };
        }
        const has_access = await group_lib.user_has_member_data_access(user.id, member_company.id, need_write);
        if (!has_access) {
            throw { err_msg: '无权限' };
        }
        return member_company;
    },
    contractOutOfDate: function (endDate) {
        let ret = false;
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (dateRegex.test(endDate) && moment(endDate).diff(moment().format('YYYY-MM-DD'), 'days') < 1) {
            ret = true;
        }
        return ret
    },
    check_contract_expiration_for_plan: async function (plan, contracts, t) {
        if (!plan.stuff.company.check_contract_expiration || contracts.length !== 1) {
            return;
        }
        const contract = contracts[0];
        let end_date = contract.end_time;
        if (contract.concern_stuff_date) {
            const contract_stuff = await db_opt.get_sq().models.contract_stuff.findOne({
                where: {
                    contractId: contract.id,
                    stuffId: plan.stuff.id,
                },
                transaction: t,
            });
            if (!contract_stuff || !contract_stuff.start_date || !contract_stuff.end_date) {
                throw { err_msg: '合同已启用物料独立有效期，请完整设置起止日期' };
            }
            end_date = contract_stuff.end_date;
            if (this.contractOutOfDate(end_date)) {
                throw { err_msg: '合同物料有效期已到期，无法确认订单' };
            }
        } else if (this.contractOutOfDate(end_date)) {
            throw { err_msg: '合同已到期，无法确认订单' };
        }
    },
    get_stat_scope_stuff_company_ids: async function (scope_company, home_company, user) {
        if (!scope_company) {
            return [];
        }
        if (scope_company.is_group && home_company && home_company.is_group && scope_company.id === home_company.id) {
            const ids = [scope_company.id];
            const member_ids = await group_lib.list_member_company_ids_for_stuff(user.id, home_company);
            ids.push(...member_ids);
            return [...new Set(ids)];
        }
        return [scope_company.id];
    },
    get_stuff_ids_for_stat_scope: async function (scope_company, home_company, user, stuff_id) {
        const sq = db_opt.get_sq();
        const company_ids = await this.get_stat_scope_stuff_company_ids(scope_company, home_company, user);
        if (company_ids.length === 0) {
            return [];
        }
        if (stuff_id) {
            const stuff = await sq.models.stuff.findByPk(stuff_id, { attributes: ['id', 'companyId'] });
            if (!stuff || !company_ids.includes(stuff.companyId)) {
                return [];
            }
            return [stuff.id];
        }
        const stuff_rows = await sq.models.stuff.findAll({
            where: { companyId: { [db_opt.Op.in]: company_ids } },
            attributes: ['id'],
        });
        return stuff_rows.map((s) => s.id);
    },
    get_all_sale_contracts: async function (_compnay, _pageNo, stuff_id) {
        let sq = db_opt.get_sq();
        if (!_compnay) {
            return { rows: [], count: 0 };
        }
        const owner_company_id = await this.get_sale_contract_owner_company_id(_compnay.id);
        const sale_company_ids = [];
        if (owner_company_id) {
            sale_company_ids.push(owner_company_id);
        }
        if (!sale_company_ids.includes(_compnay.id)) {
            sale_company_ids.push(_compnay.id);
        }
        let conditions = {
            where: {
                saleCompanyId: sale_company_ids.length === 1
                    ? sale_company_ids[0]
                    : { [db_opt.Op.in]: sale_company_ids },
            },
            order: [['updatedAt', 'DESC'], ['id', 'DESC']],
            offset: _pageNo * 20,
            limit: 20,
            include: [
                { model: sq.models.company, as: 'buy_company' },
                { model: sq.models.stuff, include: [{ model: sq.models.company }] },
                { model: sq.models.rbac_user, },
                { model: sq.models.contract_discount_scheme, as: 'discount_scheme' },
            ],
        };
        if (stuff_id != undefined) {
            conditions.include[1].where = { id: stuff_id };
            conditions.include[1].required = true;
        }
        let found_ret = await sq.models.contract.findAndCountAll({
            ...conditions,
            distinct: true,
        });
        let rows = found_ret.rows;
        let count = found_ret.count;
        rows.forEach(item => {
            item.company = item.buy_company;
            item.expired = this.contractOutOfDate(item.end_time);
        });
        let price_map = new Map();
        let scheme_map = new Map();
        if (rows.length > 0) {
            const contract_ids = rows.map(item => item.id);
            const price_rows = await sq.models.contract_stuff_price.findAll({
                where: {
                    contractId: {
                        [db_opt.Op.in]: contract_ids
                    }
                },
                include: [{ model: sq.models.stuff, attributes: ['id', 'name'], include: [{ model: sq.models.company, attributes: ['id', 'name'] }] }],
                order: [['id', 'ASC']],
            });
            price_rows.forEach((row) => {
                const cid = row.contractId;
                if (!price_map.has(cid)) {
                    price_map.set(cid, []);
                }
                price_map.get(cid).push(typeof row.toJSON === 'function' ? row.toJSON() : row);
            });
            const scheme_rows = await sq.models.contract_stuff_scheme.findAll({
                where: {
                    contractId: {
                        [db_opt.Op.in]: contract_ids
                    }
                },
                include: [
                    { model: sq.models.stuff, attributes: ['id', 'name'], include: [{ model: sq.models.company, attributes: ['id', 'name'] }] },
                    { model: sq.models.contract_discount_scheme, as: 'discount_scheme' },
                ],
                order: [['id', 'ASC']],
            });
            scheme_rows.forEach((row) => {
                const cid = row.contractId;
                if (!scheme_map.has(cid)) {
                    scheme_map.set(cid, []);
                }
                scheme_map.get(cid).push(typeof row.toJSON === 'function' ? row.toJSON() : row);
            });
        }
        const plain_rows = rows.map((item) => {
            const one = typeof item.toJSON === 'function' ? item.toJSON() : { ...item };
            one.company = one.buy_company || one.company;
            one.expired = this.contractOutOfDate(one.end_time);
            one.contract_stuff_prices = price_map.get(one.id) || [];
            one.contract_stuff_schemes = scheme_map.get(one.id) || [];
            if (one.saleCompanyId == owner_company_id) {
                one.company.name = one.company.name + ' (统一签)';
            }
            return one;
        });
        return { rows: plain_rows, count: count };
    },
    get_contract_stuff_price: async function (contract_id, stuff_id) {
        const sq = db_opt.get_sq();
        return await sq.models.contract_stuff_price.findOne({
            where: {
                contractId: contract_id,
                stuffId: stuff_id,
            }
        });
    },
    get_contract_stuff_scheme: async function (contract_id, stuff_id) {
        const sq = db_opt.get_sq();
        return await sq.models.contract_stuff_scheme.findOne({
            where: {
                contractId: contract_id,
                stuffId: stuff_id,
            },
            include: [{ model: sq.models.contract_discount_scheme, as: 'discount_scheme' }],
        });
    },
    get_contract_discount_scheme_for_stuff: async function (contract, stuff_id) {
        const stuff_scheme = await this.get_contract_stuff_scheme(contract.id, stuff_id);
        if (stuff_scheme) {
            let scheme = stuff_scheme.discount_scheme;
            if (!scheme && stuff_scheme.discountSchemeId) {
                const sq = db_opt.get_sq();
                scheme = await sq.models.contract_discount_scheme.findByPk(stuff_scheme.discountSchemeId);
            }
            if (scheme) {
                return scheme;
            }
        }
        if (contract.discountSchemeId) {
            const sq = db_opt.get_sq();
            return await sq.models.contract_discount_scheme.findByPk(contract.discountSchemeId);
        }
        return null;
    },
    get_contract_effective_unit_price: async function (contract, stuff, default_price) {
        let final_price = default_price;
        const override_price = await this.get_contract_stuff_price(contract.id, stuff.id);
        if (override_price) {
            final_price = override_price.unit_price;
        } else {
            const scheme = await this.get_contract_discount_scheme_for_stuff(contract, stuff.id);
            if (scheme) {
                final_price = Number(default_price) + Number(scheme.delta_price);
            }
        }
        return Number(Number(final_price).toFixed(2));
    },
    get_all_buy_contracts: async function (_compnay, _pageNo) {
        let sq = db_opt.get_sq();
        let conditions = {
            order: [['id', 'ASC']],
            offset: _pageNo * 20,
            limit: 20,
            include: [
                { model: sq.models.company, as: 'sale_company' },
                { model: sq.models.stuff },
                { model: sq.models.rbac_user },
            ]
        };
        let rows = await _compnay.getBuy_contracts(conditions);
        let count = await _compnay.countBuy_contracts();
        rows.forEach(item => {
            item.company = item.sale_company
            item.expired = this.contractOutOfDate(item.end_time)
        });
        return { rows: rows, count: count };
    },
    getPlansCount: async function (company, day_offset) {
        let sq = db_opt.get_sq();
        let condition = {
            plan_time: moment().add(day_offset, 'days').format('YYYY-MM-DD'),
            manual_close: false,
            [db_opt.Op.or]: [{
                status: 3,
            }, {
                status: 2,
                checkout_delay: true,
            }],
        };
        let countStuff = [];
        let stuff = await company.getStuff();
        for (let i = 0; i < stuff.length; i++) {
            const stuffItem = stuff[i];
            const stuffName = stuffItem.name;
            condition.stuffId = stuffItem.id;
            let totalCount = await sq.models.plan.sum(
                'count',
                {
                    where: condition,
                    plain: true
                }
            );
            if (stuffItem.second_unit && stuffItem.coefficient > 0) {
                totalCount *= stuffItem.coefficient;
            }
            countStuff.push({
                name: stuffName,
                count: totalCount ? totalCount : 0,
                second_unit: stuffItem.second_unit ? stuffItem.second_unit : '吨',
                second_unit_decimal: stuffItem.second_unit_decimal ? stuffItem.second_unit_decimal : 0
            })
        }
        return countStuff;
    },
    getStatistic: async function (company) {
        let statistic = {};
        let yesterday_result = await this.getPlansCount(company, -1);
        for (let i = 0; i < yesterday_result.length; i++) {
            const item = yesterday_result[i];
            if (!statistic[item.name]) {
                statistic[item.name] = { yesterday_count: 0, today_count: 0, second_unit: '吨', second_unit_decimal: 0 };
            }
            statistic[item.name].yesterday_count = item.count;
            statistic[item.name].second_unit = item.second_unit;
            statistic[item.name].second_unit_decimal = item.second_unit_decimal;

        }

        let today_result = await this.getPlansCount(company, 0);
        for (let i = 0; i < today_result.length; i++) {
            const item = today_result[i];
            if (!statistic[item.name] && item.second_unit) {
                statistic[item.name] = { yesterday_count: 0, today_count: 0, second_unit: '吨', second_unit_decimal: 0 };
            }
            statistic[item.name].today_count = item.count;
            statistic[item.name].second_unit = item.second_unit;
            statistic[item.name].second_unit_decimal = item.second_unit_decimal;
        }

        let resultArray = Object.keys(statistic).map(key => ({
            name: key,
            yesterday_count: statistic[key].yesterday_count,
            today_count: statistic[key].today_count,
            second_unit: statistic[key].second_unit,
            second_unit_decimal: statistic[key].second_unit_decimal
        }));
        return resultArray;
    },
    is_finished_plan_filter: function (condition) {
        return condition && condition.status == 3 && !!condition.hide_manual_close;
    },
    resolve_plan_list_order: function (sq, condition) {
        if (this.is_finished_plan_filter(condition)) {
            return [
                [sq.fn('TIMESTAMP', sq.col('enter_time')), 'DESC'],
                ['id', 'DESC'],
            ];
        }
        return [
            [sq.fn('TIMESTAMP', sq.col('plan_time')), 'DESC'],
            ['id', 'DESC'],
        ];
    },
    make_plan_where_condition: function (_condition, search_buy = false) {
        let sq = db_opt.get_sq();
        let where_condition = {
            [db_opt.Op.and]: [
                sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                    [db_opt.Op.gte]: sq.fn('TIMESTAMP', _condition.start_time)
                }),
                sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                    [db_opt.Op.lte]: sq.fn('TIMESTAMP', _condition.end_time)
                }),
            ]
        };
        if (search_buy) {
            where_condition[db_opt.Op.and].push({ is_buy: true });
        }
        else {
            where_condition[db_opt.Op.and].push({ is_buy: false });
        }
        if (_condition.status != undefined) {
            let status_filter = {
                [db_opt.Op.or]: [
                    { status: _condition.status },
                ],
            }
            if (_condition.only_count) {
                if (_condition.status == 2) {
                    status_filter = {
                        status: 2,
                        count: 0,
                    }
                }
                else if (_condition.status == 3) {
                    status_filter[db_opt.Op.or].push({
                        [db_opt.Op.and]: [
                            {
                                status: 2,
                                checkout_delay: true,
                                count: {
                                    [db_opt.Op.gt]: 0
                                }
                            }
                        ]
                    });
                }
            }
            where_condition[db_opt.Op.and].push(status_filter);
        }
        if (_condition.stuff_id != undefined) {
            where_condition[db_opt.Op.and].push({ stuffId: _condition.stuff_id });
        }
        if (_condition.company_id != undefined) {
            where_condition[db_opt.Op.and].push({ companyId: _condition.company_id });
        }
        if (_condition.hide_manual_close != undefined) {
            if (_condition.hide_manual_close) {
                where_condition[db_opt.Op.and].push({ manual_close: false });
            }
            else {
                where_condition[db_opt.Op.and].push({ manual_close: true });
            }
        }
        if (_condition.only_entered != undefined) {
            if (_condition.only_entered) {
                where_condition[db_opt.Op.and].push({
                    enter_time: {
                        [db_opt.Op.ne]: null
                    }
                });
                where_condition[db_opt.Op.and].push({
                    enter_time: {
                        [db_opt.Op.ne]: ''
                    }
                });
            } else {
                where_condition[db_opt.Op.and].push({
                    enter_time: {
                        [db_opt.Op.or]: [null, '']
                    }
                });
            }
        }
        return where_condition;
    },
    replace_plan2archive: async function (_plan) {
        let ret = undefined;
        if (_plan.status == 3) {
            let archive_plan = await _plan.getArchive_plan();
            if (archive_plan) {
                ret = JSON.parse(archive_plan.content);
                ret.stuff.concern_fapiao = _plan.stuff.concern_fapiao;
                ret.fapiao_delivered = _plan.fapiao_delivered;
                ret.extra_info_contents = _plan.extra_info_contents;
                if (ret.fc_info) {
                    for (let fc_table_key in ret.fc_info) {
                        let orig_fc_info = await fc_lib.get_all_fc_plan_table(_plan);
                        ret.fc_info[fc_table_key].template_path = orig_fc_info[fc_table_key]?.template_path;
                    }
                }
            }
        }

        return ret;
    },
    checkDuplicatePlans: async function (current_plan, only_one_company = false) {
        try {
            let sq = db_opt.get_sq();
            // 查找 plan 表中除了当前 planId 以外的未关闭状态的重复计划
            const empty_plate_vehicle = await sq.models.vehicle.findOne({
                where: {
                    plate: '',
                    is_behind: true
                }
            });
            let emp_vehicle_id = empty_plate_vehicle ? empty_plate_vehicle.id : 0;
            let where_condition = {
                id: { [db_opt.Op.ne]: current_plan.id },
                status: { [db_opt.Op.ne]: 3 },
                [db_opt.Op.or]: [
                    { mainVehicleId: current_plan.main_vehicle.id },
                    {
                        [db_opt.Op.and]: [
                            { behindVehicleId: current_plan.behind_vehicle.id },
                            { behindVehicleId: { [db_opt.Op.ne]: emp_vehicle_id } }
                        ],
                    },
                    { driverId: current_plan.driver.id }
                ],
                plan_time: current_plan.plan_time
            };
            if (only_one_company) {
                where_condition.stuffId = current_plan.stuffId;
                where_condition.status = {
                    [db_opt.Op.in]: [1, 2]
                }
            }

            const duplicatePlan = await sq.models.plan.findOne({
                where: where_condition,
                include: util_lib.plan_detail_include()
            });

            if (duplicatePlan) {
                // 构建重复提示信息
                let duplicateInfo = '';
                if (duplicatePlan.mainVehicleId === current_plan.main_vehicle.id) {
                    duplicateInfo = `此计划中的主车号 ${current_plan.main_vehicle.plate} 与 ${duplicatePlan.plan_time} 的其他计划重复`;
                } else if (duplicatePlan.behindVehicleId === current_plan.behindVehicleId) {
                    duplicateInfo = `此计划中的挂车号 ${current_plan.behind_vehicle.plate} 与 ${duplicatePlan.plan_time} 的其他计划重复`;
                } else {
                    duplicateInfo = `此计划中的司机手机号 ${current_plan.driver.phone} 与 ${duplicatePlan.plan_time} 的其他计划重复`;
                }
                const buyer_name = duplicatePlan.company && duplicatePlan.company.name ? duplicatePlan.company.name : '未知下单方';
                const seller_name = duplicatePlan.stuff && duplicatePlan.stuff.company && duplicatePlan.stuff.company.name
                    ? duplicatePlan.stuff.company.name
                    : '未知接单方';
                return {
                    isDuplicate: true,
                    message: `${duplicateInfo},下单方是${buyer_name},接单方是${seller_name}。请核对信息!`
                };
            }

            return { isDuplicate: false, message: '' };
        } catch (error) {
            console.error('检查重复计划时发生错误:', error);
            return { isDuplicate: false, message: '' };
        }
    },
    // 通用搜索函数
    searchPlansByModel: async function (model, where_condition, search_condition, replacePlanFn, isUserModel = false) {
        let result = [];
        let count;
        const only_count = !!search_condition.only_count;
        const query_condition = { ...search_condition };
        delete query_condition.only_count;
        // 根据模型类型选择查询方法
        if (isUserModel) {
            count = await model.countPlans({ where: where_condition });
            if (!only_count) {
                let plans = await model.getPlans(query_condition);
                for (const element of plans) {
                    result.push(await this.processPlan(element, replacePlanFn));
                }
            }
        } else {
            let sq = db_opt.get_sq();
            count = await sq.models.plan.count({ where: where_condition });
            if (!only_count) {
                let plans = await sq.models.plan.findAll(query_condition);
                for (const element of plans) {
                    result.push(await this.processPlan(element, replacePlanFn));
                }
            }
        }

        return { rows: result, count: count };
    },
    processPlan: async function (element, replacePlanFn) {
        let arc_p = await replacePlanFn(element);
        let result = arc_p || element;
        this.setDuplicateInfoAndCompany(result);
        return result;
    },
    setDuplicateInfoAndCompany: function (element) {
        element.duplicateInfo = {
            isDuplicate: element.dup_info && element.dup_info.length > 0,
            message: element.dup_info ? element.dup_info : '',
        };
        if (!element.company) {
            element.company = { name: '(司机选择)' };
        }
    },
    can_user_view_plan_as_customer_or_supplier: async function (token, plan, is_buy) {
        let user = await rbac_lib.get_user_by_token(token);
        let opt_company = await rbac_lib.get_company_by_token(token);
        if (!user || !plan || !opt_company) {
            return false;
        }
        if (plan.rbac_user?.id === user.id) {
            return true;
        }
        if (plan.companyId === opt_company.id) {
            return true;
        }
        const authorized_ids = await this.get_authorized_counterparty_company_ids_for_user(user.id, opt_company.id, is_buy);
        if (plan_matches_authorized_counterparty(plan, authorized_ids)) {
            return true;
        }
        if (opt_company.is_group) {
            const candidates = [plan.company, plan.stuff?.company].filter(Boolean);
            for (const target_company of candidates) {
                if (target_company.parentGroupCompanyId === opt_company.id
                    && await group_lib.user_has_member_data_access(user.id, target_company.id, true)) {
                    return true;
                }
            }
        }
        return false;
    },
    can_user_view_plan_as_management: async function (token, plan, is_buy, stat_context_company_id) {
        let company = await group_lib.resolve_stat_company(token, stat_context_company_id);
        let user = await rbac_lib.get_user_by_token(token);
        let opt_company = await rbac_lib.get_company_by_token(token);
        if (!company || !plan) {
            return false;
        }
        if (plan.is_buy !== is_buy) {
            return false;
        }
        const stuff_list = await company.getStuff({ paranoid: false });
        const stuff_ids = stuff_list.map((item) => item.id);
        if (stuff_ids.includes(plan.stuffId)) {
            return true;
        }
        if (opt_company?.is_group && user) {
            const candidates = [plan.company, plan.stuff?.company].filter(Boolean);
            for (const target_company of candidates) {
                if (target_company.parentGroupCompanyId === opt_company.id
                    && await group_lib.user_has_member_data_access(user.id, target_company.id, true)) {
                    return true;
                }
            }
        }
        return false;
    },
    get_order_detail: async function (plan_id, token, view_role, stat_context_company_id) {
        let plan = await util_lib.get_single_plan_by_id(plan_id);
        if (!plan) {
            throw create_api_error('订单不存在');
        }
        let has_permission = false;
        switch (view_role) {
            case 'sale_management':
                has_permission = await this.can_user_view_plan_as_management(token, plan, false, stat_context_company_id);
                break;
            case 'buy_management':
                has_permission = await this.can_user_view_plan_as_management(token, plan, true, stat_context_company_id);
                break;
            case 'customer':
                has_permission = await this.can_user_view_plan_as_customer_or_supplier(token, plan, false);
                break;
            case 'supplier':
                has_permission = await this.can_user_view_plan_as_customer_or_supplier(token, plan, true);
                break;
            default:
                break;
        }
        if (!has_permission) {
            throw create_api_error('无权限');
        }
        let result = await this.processPlan(plan, this.replace_plan2archive.bind(this));
        if (typeof result?.toJSON === 'function') {
            result = result.toJSON();
            // toJSON 不会保留 processPlan 挂在实例上的非字段属性
            this.setDuplicateInfoAndCompany(result);
        }
        return result;
    },
    build_plan_search_condition: function (sq, where_condition, _pageNo, _condition, brief = false) {
        return {
            order: this.resolve_plan_list_order(sq, _condition),
            offset: _pageNo * 20,
            limit: 20,
            where: where_condition,
            include: brief ? util_lib.plan_brief_include() : util_lib.plan_detail_include(),
            only_count: !!_condition.only_count,
        };
    },
    plan_list_replace_fn: function (brief = false) {
        if (brief) {
            return async function (plan) { return plan; };
        }
        return this.replace_plan2archive.bind(this);
    },
    search_bought_plans: async function (user, _pageNo, _condition, is_buy = false, brief = false) {
        let sq = db_opt.get_sq();
        let where_condition = this.make_plan_where_condition(_condition, is_buy);
        let search_condition = this.build_plan_search_condition(sq, where_condition, _pageNo, _condition, brief);
        return await this.searchPlansByModel(user, where_condition, search_condition, this.plan_list_replace_fn(brief), true);
    },
    search_bought_plans_as_buyer_company: async function (company, _pageNo, _condition, is_buy = false, brief = false) {
        let sq = db_opt.get_sq();
        let where_condition = this.make_plan_where_condition(_condition, is_buy);
        where_condition[db_opt.Op.and].push({ companyId: company.id });
        let search_condition = this.build_plan_search_condition(sq, where_condition, _pageNo, _condition, brief);
        return await this.searchPlansByModel(company, where_condition, search_condition, this.plan_list_replace_fn(brief), false);
    },
    get_authorized_counterparty_company_ids_for_user: async function (user_id, home_company_id, is_buy = false) {
        let sq = db_opt.get_sq();
        const attr_key = is_buy ? 'buyCompanyId' : 'saleCompanyId';
        const where_clause = is_buy
            ? { saleCompanyId: home_company_id }
            : { buyCompanyId: home_company_id };
        const contracts = await sq.models.contract.findAll({
            attributes: [attr_key],
            where: where_clause,
            include: [{
                model: sq.models.rbac_user,
                where: { id: user_id },
                required: true,
                attributes: [],
                through: { attributes: [] },
            }],
        });
        const company_id_set = new Set();
        for (let i = 0; i < contracts.length; i++) {
            const company_id = contracts[i][attr_key];
            if (company_id) {
                company_id_set.add(company_id);
            }
        }
        // 合同中的对手方可能是集团公司，而实际下单物料属于其成员公司。
        // 这里把对手方公司的成员公司ID一并纳入授权范围，避免漏查同公司他人订单。
        if (company_id_set.size > 0) {
            const owner_ids = Array.from(company_id_set);
            const member_companies = await sq.models.company.findAll({
                attributes: ['id'],
                where: {
                    parentGroupCompanyId: {
                        [db_opt.Op.in]: owner_ids,
                    }
                }
            });
            for (let i = 0; i < member_companies.length; i++) {
                company_id_set.add(member_companies[i].id);
            }
        }
        return Array.from(company_id_set);
    },
    search_bought_plans_with_contract_authorization: async function (user, buyer_company, _pageNo, _condition, is_buy = false, brief = false) {
        let sq = db_opt.get_sq();
        let where_condition = this.make_plan_where_condition(_condition, is_buy);
        where_condition[db_opt.Op.and].push({ companyId: buyer_company.id });

        const authorized_sale_company_ids = await this.get_authorized_counterparty_company_ids_for_user(user.id, buyer_company.id, is_buy);
        let authorized_stuff_ids = [];
        if (authorized_sale_company_ids.length > 0) {
            const authorized_stuff = await sq.models.stuff.findAll({
                attributes: ['id'],
                where: {
                    companyId: {
                        [db_opt.Op.in]: authorized_sale_company_ids,
                    }
                }
            });
            authorized_stuff_ids = authorized_stuff.map((item) => item.id);
        }

        const or_condition = [{ rbacUserId: user.id }];
        if (authorized_stuff_ids.length > 0) {
            or_condition.push({
                stuffId: {
                    [db_opt.Op.in]: authorized_stuff_ids,
                },
            });
        }
        where_condition[db_opt.Op.and].push({
            [db_opt.Op.or]: or_condition,
        });

        let search_condition = this.build_plan_search_condition(sq, where_condition, _pageNo, _condition, brief);

        return await this.searchPlansByModel(buyer_company, where_condition, search_condition, this.plan_list_replace_fn(brief), false);
    },
    search_sold_plans: async function (_company, _pageNo, _condition, is_buy = false, brief = false) {
        let sq = db_opt.get_sq();
        let where_condition = this.make_plan_where_condition(_condition, is_buy);

        let stuff_or = [];
        let stuff = await _company.getStuff({ paranoid: false });
        for (let index = 0; index < stuff.length; index++) {
            const element = stuff[index];
            stuff_or.push({ stuffId: element.id });
        }
        where_condition[db_opt.Op.and].push({
            [db_opt.Op.or]: stuff_or,
        });

        let search_condition = this.build_plan_search_condition(sq, where_condition, _pageNo, _condition, brief);
        return await this.searchPlansByModel(_company, where_condition, search_condition, this.plan_list_replace_fn(brief), false);
    },
    update_single_plan: async function (_plan_id, _token, _update_data) {
        let sq = db_opt.get_sq();
        let plan = await sq.models.plan.findByPk(_plan_id);

        if (!plan || (plan.enter_time && plan.enter_time.length > 0) || (plan.status == 3)) {
            throw { err_msg: '已进厂,无法修改' };
        }
        if (plan.register_time && plan.register_time.length > 0) {
            throw { err_msg: '车辆已排号,无法修改,建议操作过号后再修改' };
        }
        let company = await plan.getCompany();
        let owner_company = (await util_lib.get_single_plan_by_id(_plan_id)).stuff.company;
        // 判断是否在黑名单中
        if (await this.is_in_blacklist(owner_company.id, _update_data.driver_id, _update_data.main_vehicle_id, _update_data.behind_vehicle_id)) {
            throw { err_msg: '更新计划失败，司机或车辆已被列入黑名单' };
        }
        let opt_company = await rbac_lib.get_company_by_token(_token);
        let opt_user = await rbac_lib.get_user_by_token(_token);
        let has_permission = false;
        if (company && opt_company && company.id == opt_company.id) {
            has_permission = true;
        }
        if (!has_permission && owner_company && opt_company && owner_company.id == opt_company.id) {
            has_permission = true;
        }
        if (!has_permission && plan && plan.is_buy === false && opt_company && opt_company.is_group === true && opt_user) {
            if (company && company.parentGroupCompanyId === opt_company.id) {
                has_permission = await group_lib.user_has_member_data_access(opt_user.id, company.id, true);
            }
            if (!has_permission && owner_company && owner_company.parentGroupCompanyId === opt_company.id) {
                has_permission = await group_lib.user_has_member_data_access(opt_user.id, owner_company.id, true);
            }
        }
        if (has_permission) {
            let change_comment = '';
            if (_update_data.plan_time != undefined) {
                change_comment += '计划时间由' + plan.plan_time + '改为' + _update_data.plan_time + ';\n';
                plan.plan_time = _update_data.plan_time;
            }
            if (_update_data.main_vehicle_id != undefined) {
                let orig_main_vehicle = await plan.getMain_vehicle();
                let new_main_vehicle = await sq.models.vehicle.findByPk(_update_data.main_vehicle_id);
                if (orig_main_vehicle && new_main_vehicle) {
                    change_comment += '主车辆由' + orig_main_vehicle.plate + '改为' + new_main_vehicle.plate + ';\n';
                }
                plan.setMain_vehicle(new_main_vehicle);
            }
            if (_update_data.behind_vehicle_id != undefined) {
                let orig_behind_vehicle = await plan.getBehind_vehicle();
                let new_behind_vehicle = await sq.models.vehicle.findByPk(_update_data.behind_vehicle_id);
                if (orig_behind_vehicle && new_behind_vehicle) {
                    change_comment += '挂车辆由' + orig_behind_vehicle.plate + '改为' + new_behind_vehicle.plate + ';\n';
                }
                plan.setBehind_vehicle(new_behind_vehicle);
            }
            if (_update_data.driver_id != undefined) {
                let orig_driver = await plan.getDriver();
                let new_driver = await sq.models.driver.findByPk(_update_data.driver_id);
                if (orig_driver && new_driver) {
                    change_comment += '司机电话由' + orig_driver.phone + '改为' + new_driver.phone + ';\n';
                }
                plan.setDriver(new_driver);
            }
            if (_update_data.comment != undefined) {
                change_comment += '备注由' + plan.comment + '改为' + _update_data.comment + ';\n';
                plan.comment = _update_data.comment;
            }
            if (_update_data.use_for != undefined) {
                change_comment += '用途由' + plan.use_for + '改为' + _update_data.use_for + ';\n';
                plan.use_for = _update_data.use_for;
            }
            if (_update_data.drop_address != undefined) {
                change_comment += '卸货地址由' + plan.drop_address + '改为' + _update_data.drop_address + ';\n';
                plan.drop_address = _update_data.drop_address;
            }
            if (_update_data.trans_company_name != undefined) {
                change_comment += '承运公司由' + plan.trans_company_name + '改为' + _update_data.trans_company_name + ';\n';
                plan.trans_company_name = _update_data.trans_company_name;
            }
            await plan.save();
            this.mark_dup_info(plan.id);
            await this.record_plan_history(plan, (await rbac_lib.get_user_by_token(_token)).name, change_comment);
        }
        else {
            throw { err_msg: '无权限' };
        }
    },
    authorize_user2contract: async function (_phone, _contract_id, _token) {
        let sq = db_opt.get_sq();
        let user = await rbac_lib.add_user(_phone);
        let company = await rbac_lib.get_company_by_token(_token);
        let contract = await sq.models.contract.findByPk(_contract_id);
        if (contract && user && company && await this.has_contract_operate_permission(company, contract)) {
            if (! await contract.hasRbac_user(user)) {
                await contract.addRbac_user(user);
            }
        }
        else {
            throw { err_msg: '无权限' };
        }
    },
    unauthorize_user2contract: async function (_phone, _contract_id, _token) {
        let sq = db_opt.get_sq();
        let user = await rbac_lib.add_user(_phone);
        let company = await rbac_lib.get_company_by_token(_token);
        let contract = await sq.models.contract.findByPk(_contract_id);
        if (contract && user && company && await this.has_contract_operate_permission(company, contract)) {
            if (await contract.hasRbac_user(user)) {
                await contract.removeRbac_user(user);
            }
        }
        else {
            throw { err_msg: '无权限' };
        }
    },
    confirm_single_plan: async function (_plan_id, _token, force = false, t = null) {
        await this.action_in_plan(_plan_id, _token, 0, async (plan, t) => {
            let company_id = 0;
            if (plan.company) {
                company_id = plan.company.id;
            }
            if (plan.stuff.company.dup_not_permit) {
                let duplicateCheck = await this.checkDuplicatePlans(plan, true);
                if (duplicateCheck.isDuplicate) {
                    throw { err_msg: duplicateCheck.message };
                }
            }
            // 开启资质检查
            if (plan.stuff.company.check_qualification) {
                // 只有下单方上传过资质附件，填写过有效期并且有效期没过期时才能确认计划
                let hasValidQualification = plan.company.attachment && plan.company.qualification_expiration_date && new Date(plan.company.qualification_expiration_date) > new Date();
                if (!hasValidQualification) {
                    throw { err_msg: '下单方的资质附件未上传或未填写有效期' };
                }
            }

            let contracts = await this.pick_sale_contracts_for_supply(
                await this.get_sale_contracts_for_buyer_and_supply_company(company_id, plan.stuff.company.id, false, t),
                plan.stuff.company.id,
                plan.stuff.id
            );
            const expiration_contracts = plan.is_buy && plan.stuff.company.check_contract_expiration
                ? await this.pick_sale_contracts_for_supply(
                    await this.get_sale_contracts_for_buyer_and_supply_company(plan.stuff.company.id, company_id, false, t),
                    company_id,
                    plan.stuff.id
                )
                : contracts;
            await this.check_contract_expiration_for_plan(plan, expiration_contracts, t);
            let creator = await plan.getRbac_user();
            if (force || (creator && ((contracts.length == 1 && await contracts[0].hasRbac_user(creator)) || plan.is_buy))) {
                plan.status = 1;
                plan.checkout_delay = plan.stuff.checkout_delay;
                let delegate = undefined;
                if (contracts.length == 1) {
                    delegate = await contracts[0].getDelegate();
                }
                if (delegate) {
                    await plan.setDelegate(delegate);
                }
                await plan.save();
                wx_api_util.send_plan_status_msg(plan);
                await this.rp_history_confirm(plan, (await rbac_lib.get_user_by_token(_token)).name);
                if (!plan.is_buy) {
                    await this.verify_plan_pay(plan, t);
                }
                else {
                    hook_plan('order_ready', plan);
                }
            }
            else {
                throw { err_msg: plan.company.name + '的报计划人未授权' };
            }
            if (plan.stuff.manual_weight) {
                await this.prepare_sct_value(plan);
            }
        }, force, t, true);
    },
    verify_pay_against_same_company: function (company_id, skip_plan_ids = []) {
        let pending = g_verify_pay_pending_map.get(company_id);
        if (!pending) {
            pending = {
                skip_plan_id_set: new Set(),
                timer: null,
            };
            g_verify_pay_pending_map.set(company_id, pending);
        }
        for (let plan_id of skip_plan_ids || []) {
            pending.skip_plan_id_set.add(plan_id);
        }
        if (pending.timer) {
            clearTimeout(pending.timer);
        }
        pending.timer = setTimeout(async () => {
            let rl = await g_vpcs_mutex.acquire();
            try {
                if (g_verify_pay_pending_map.get(company_id) !== pending) {
                    return;
                }
                g_verify_pay_pending_map.delete(company_id);
                if (g_verify_pay_company_set.has(company_id)) {
                    return;
                }
                g_verify_pay_company_set.add(company_id);
                try {
                    await db_opt.get_sq().transaction({
                        savepoint: true,
                        isolationLevel: Sequelize.Transaction.ISOLATION_LEVELS.READ_COMMITTED
                    }, async (t) => {
                        let plans = await db_opt.get_sq().models.plan.findAll({ where: { status: 1, is_buy: false, companyId: company_id } });
                        for (let element of plans) {
                            if (pending.skip_plan_id_set.has(element.id)) {
                                continue;
                            }
                            await this.verify_plan_pay(element, t);
                        }
                    });
                } finally {
                    g_verify_pay_company_set.delete(company_id);
                }
            }
            catch (e) {
            }
            finally {
                rl();
            }
        }, 1000);
    },
    plan_close: async function (plan, name, is_cancel = false, no_need_cast = false, t = undefined) {
        let need_verify_balance = false;
        if (plan.status == 2 && !plan.is_buy) {
            need_verify_balance = true;
        }
        if (plan.status == 3) {
            throw { err_msg: '已关闭,无法再次关闭' };
        }
        if (plan.enter_time && plan.enter_time.length > 0) {
            throw { err_msg: '已进厂,无法关闭' };
        }
        if (plan.status == 2 && plan.count != 0 && plan.checkout_delay) {
            throw { err_msg: '等待下单方确认,无法关闭' };
        }
        if (plan.call_time) {
            await field_lib.handle_cancel_check_in(plan);
        }
        await hook_plan('order_close', plan);
        plan.status = 3;
        plan.manual_close = true;
        await plan.save();
        let buy_company = plan.company;
        if (buy_company && need_verify_balance) {
            this.verify_pay_against_same_company(buy_company.id);
        }
        if (!no_need_cast) {
            wx_api_util.send_plan_status_msg(plan);
        }
        if (is_cancel) {
            await this.rp_history_cancel(plan, name);
        }
        else {
            await this.rp_history_close(plan, name);
        }
        await trade_lib.unlink_linked_trade_order(plan, name, t);
    },
    plan_enter: async function (_plan_id, _token, is_exit = false, existing_t = null) {
        let tmp_plan = await util_lib.get_single_plan_by_id(_plan_id);
        let status_req = 2;
        if (tmp_plan && tmp_plan.is_buy) {
            status_req = 1;
        }
        await this.action_in_plan(_plan_id, _token, status_req, async (plan, t) => {
            if (is_exit) {
                if (plan.enter_time && plan.enter_time.length > 0) {
                    await field_lib.handle_cancel_enter(plan);
                    await this.rp_history_exit(plan, (await rbac_lib.get_user_by_token(_token)).name);
                }
                else {
                    throw { err_msg: '未进厂' };
                }
            }
            else {
                if (plan.enter_time && plan.enter_time.length > 0) {
                    throw { err_msg: '已进厂' };
                }
                plan.enter_time = moment().format('YYYY-MM-DD HH:mm:ss');
                await plan.save({ transaction: t });
                await this.rp_history_enter(plan, (await rbac_lib.get_user_by_token(_token)).name);
            }
        }, false, existing_t);
    },
    plan_rollback: async function (_plan_id, _token, msg, for_checkout_rollback = false, existing_t = null, allow_group_member_operate = false) {
        await this.action_in_plan(_plan_id, _token, -1, async (plan, t) => {
            let need_verify_balance = false;
            let skip_self_auto_verify = false;
            let checkout_rollback_done = false;
            let rollback_content = '';
            if (plan.manual_close) {
                throw { err_msg: '已关闭,无法回退' };
            }
            if (for_checkout_rollback && plan.status == 3) {
                rollback_content = '回退结算';
                if (plan.is_buy) {
                    plan.status = 1;
                }
                else {
                    plan.status = 2;
                    await this.plan_undo_cost(plan);
                    need_verify_balance = true;
                }
            } else if (plan.status == 1) {
                if (plan.enter_time && plan.enter_time.length > 0) {
                    await this.plan_enter(_plan_id, _token, true, t);
                    return;
                }
                else {
                    plan.status = 0;
                    rollback_content = '回退确认';
                    if (plan.register_time) {
                        await field_lib.handle_cancel_check_in(plan);
                    }
                }
            } else if (plan.status == 2) {
                if (plan.checkout_delay && plan.count != 0) {
                    plan.count = 0;
                    plan.p_time = '';
                    plan.p_weight = 0;
                    plan.m_time = '';
                    plan.m_weight = 0;
                    rollback_content = '回退发车';
                } else if (plan.enter_time && plan.enter_time.length > 0) {
                    await this.plan_enter(_plan_id, _token, true, t);
                    return;
                }
                else {
                    plan.status = 1;
                    rollback_content = '回退验款';
                    skip_self_auto_verify = true;
                    if (plan.register_time) {
                        await field_lib.handle_cancel_check_in(plan);
                    }
                    need_verify_balance = true;
                }
            } else if (plan.status == 3) {
                await this.plan_rollback(plan.id, _token, msg, true, t, allow_group_member_operate);
                checkout_rollback_done = true;
                if (plan.checkout_delay) {
                    return;
                }
                plan.count = 0;
                plan.p_time = '';
                plan.p_weight = 0;
                plan.m_time = '';
                plan.m_weight = 0;
                rollback_content = '回退发车';
            } else {
                throw { err_msg: '无法回退' };
            }
            rollback_content += ':' + msg;
            await plan.save({ transaction: t });
            wx_api_util.send_plan_status_msg(plan)
            const operator = (await rbac_lib.get_user_by_token(_token)).name;
            await this.record_plan_history(plan, operator, rollback_content);
            const is_delivery_rollback = rollback_content.startsWith('回退结算') || rollback_content.startsWith('回退发车');
            if (is_delivery_rollback && (for_checkout_rollback || !checkout_rollback_done)) {
                await trade_lib.rollback_linked_trade_order(plan, rollback_content, operator, t);
            }
            if (need_verify_balance) {
                const skip_plan_ids = skip_self_auto_verify ? [plan.id] : [];
                this.verify_pay_against_same_company(plan.company.id, skip_plan_ids);
            }
        }, false, existing_t, allow_group_member_operate);
    },
    plan_cost: async function (plan) {
        let contracts = await this.pick_sale_contracts_for_supply(
            await this.get_sale_contracts_for_buyer_and_supply_company(plan.company.id, plan.stuff.company.id),
            plan.stuff.company.id,
            plan.stuffId,
        );
        if (contracts.length == 1) {
            let contract = contracts[0];
            let decrease_cash = plan.unit_price * plan.count;
            contract.balance -= decrease_cash
            await contract.save();
            await contract.createBalance_history({
                time: moment().format('YYYY-MM-DD HH:mm:ss'),
                operator: '系统',
                comment: '出货扣除',
                cash_increased: -decrease_cash
            });
            if (await plan.stuff.getKing_dee_start_config()) {
                try {
                    let kdc = plan.king_dee_comment ? plan.king_dee_comment + ';\n' : '';
                    let ticket_code = await king_dee_start_lib.sale_out(contract.customer_code, plan.stuff, plan.unit_price, plan.count);
                    plan.king_dee_comment = kdc + '金蝶出库成功,单据编号:' + ticket_code;
                } catch (error) {
                    console.error('金蝶出库失败:', error);
                    plan.king_dee_comment = '金蝶出库失败:' + error
                } finally {
                    await plan.save();
                }
            }
        }
    },
    plan_undo_cost: async function (plan) {
        let contracts = await this.pick_sale_contracts_for_supply(
            await this.get_sale_contracts_for_buyer_and_supply_company(plan.company.id, plan.stuff.company.id),
            plan.stuff.company.id,
            plan.stuffId,
        );
        if (contracts.length == 1) {
            let contract = contracts[0];
            let decrease_cash = plan.unit_price * plan.count;
            contract.balance += decrease_cash
            await contract.save();
            await contract.createBalance_history({
                time: moment().format('YYYY-MM-DD HH:mm:ss'),
                operator: '系统',
                comment: '回退出货增加',
                cash_increased: decrease_cash
            });
            try {
                let last_line = (plan.king_dee_comment || '').split('\n').pop();
                if (last_line.indexOf('金蝶出库成功,单据编号:') == 0) {
                    let ticket_code = last_line.replace('金蝶出库成功,单据编号:', '');
                    await king_dee_start_lib.undo_sale_out(ticket_code, plan.stuff);
                    plan.king_dee_comment += '\n金蝶出库已回退,单据编号:' + ticket_code;
                }
            } catch (error) {
                console.error('金蝶回退出库失败:', error);
                plan.king_dee_comment += '\n金蝶回退出库失败:' + error;
            } finally {
                await plan.save();
            }
        }
    },
    verify_plan_pay: async function (_plan, _t) {
        let plan4next = undefined;
        let opt_func = async () => {
            let plan = await util_lib.get_single_plan_by_id(_plan.id);
            if (plan?.status != 1) {
                return;
            }
            let { arrears } = await this.calculate_plan_arrears(plan, plan.unit_price);
            let latest = await util_lib.get_single_plan_by_id(_plan.id);
            if (latest?.status != 1) {
                return;
            }
            if (arrears <= 0) {
                latest.status = 2;
                latest.arrears = 0;
                await latest.save();
                await this.rp_history_pay(latest, '自动');
                plan4next = latest;
            } else {
                latest.arrears = arrears;
                await latest.save();
            }
        };
        let rl = await mutex.acquire();
        try {
            if (_t) {
                await opt_func();
            }
            else {
                await db_opt.get_sq().transaction({ savepoint: true }, async (t) => {
                    await opt_func();
                });
            }
            if (plan4next) {
                wx_api_util.send_plan_status_msg(plan4next);
                hook_plan('order_ready', plan4next);
            }
        } finally {
            rl();
        }
    },
    manual_pay_plan: async function (_plan_id, _token) {
        await this.action_in_plan(_plan_id, _token, 1, async (plan, t) => {
            if (!plan.is_buy) {
                plan.status = 2;
                plan.arrears = 0;
                wx_api_util.send_plan_status_msg(plan);
                await plan.save({ transaction: t });
                await this.rp_history_pay(plan, (await rbac_lib.get_user_by_token(_token)).name);
                hook_plan('order_ready', plan);
            }
        }, false, null, true);
        let plan = await util_lib.get_single_plan_by_id(_plan_id);
        this.verify_pay_against_same_company(plan.company.id);
    },
    dup_plan: async function (plan, token, t) {
        let sq = db_opt.get_sq();
        let new_plan_req = {
            plan_time: moment().format('YYYY-MM-DD'),
            comment: plan.comment,
            use_for: plan.use_for,
        };
        let new_plan = await sq.models.plan.create(new_plan_req);
        await new_plan.setCompany(plan.company);
        await new_plan.setStuff(plan.stuff);
        await new_plan.setDriver(plan.driver);
        await new_plan.setMain_vehicle(plan.main_vehicle);
        await new_plan.setBehind_vehicle(plan.behind_vehicle);
        await new_plan.setRbac_user(plan.rbac_user);
        await this.rp_history_create(new_plan, "自动");
        new_plan.unit_price = plan.unit_price
        new_plan.status = 0;
        new_plan.is_repeat = plan.is_repeat;
        new_plan.is_proxy = plan.is_proxy;
        new_plan.is_buy = plan.is_buy
        new_plan.trans_company_name = plan.trans_company_name;
        await new_plan.save();
        try {
            if (t) {
                await sq.transaction({ transaction: t }, async (confirm_t) => {
                    await this.confirm_single_plan(new_plan.id, token, true, confirm_t);
                });
            }
            else {
                await this.confirm_single_plan(new_plan.id, token, true);
            }
        }
        catch (err) {
            console.error(err);
        }
    },
    generate_ticket_no: async function (plan, external_ticket_no) {
        let ret = '';
        if (external_ticket_no && external_ticket_no.length > 0 && !plan.stuff.ticket_prefix && !(plan.dispatch_config && plan.dispatch_config.ticket_prefix)) {
            ret = external_ticket_no;
        }
        else {
            let add_base = 'day';
            if (plan.stuff.add_base) {
                add_base = plan.stuff.add_base;
            }
            let prefix = plan.stuff.ticket_prefix ? plan.stuff.ticket_prefix : 'TK';
            let statistic_object = plan.stuff;
            if (plan.dispatch_config && plan.dispatch_config.ticket_prefix) {
                prefix = plan.dispatch_config.ticket_prefix;
                statistic_object = plan.dispatch_config;
            }
            const date = moment().format('YYYYMMDD');
            let vehicle_count = await statistic_object.countPlans({
                where: {
                    ticket_no: {
                        [db_opt.Op.ne]: null
                    },
                    count: {
                        [db_opt.Op.ne]: 0
                    },
                    [db_opt.Op.or]: [
                        {
                            m_time: {
                                [db_opt.Op.gte]: moment().startOf(add_base).format('YYYY-MM-DD HH:mm:ss'),
                                [db_opt.Op.lte]: moment().endOf(add_base).format('YYYY-MM-DD HH:mm:ss')
                            }
                        },
                        {
                            p_time: {
                                [db_opt.Op.gte]: moment().startOf(add_base).format('YYYY-MM-DD HH:mm:ss'),
                                [db_opt.Op.lte]: moment().endOf(add_base).format('YYYY-MM-DD HH:mm:ss')
                            }
                        }
                    ]
                }
            });
            cur_day_no = vehicle_count + 1;
            const countStr = cur_day_no ? cur_day_no.toString().padStart(4, '0') : '0000';
            ret = `${prefix}${date}${countStr}`;
        }
        return ret;
    },
    deliver_plan: async function (_plan_id, _token, _count, p_weight, m_weight, p_time, m_time, ticket_no, seal_no, existing_t) {
        let tmp_plan = await util_lib.get_single_plan_by_id(_plan_id);
        let status_req = 2;
        if (tmp_plan && tmp_plan.is_buy) {
            status_req = 1;
        }
        await this.action_in_plan(_plan_id, _token, status_req, async (plan, t) => {
            let complex_plugin = await all_plugin.get_plugin_by_name(plan.stuff.complex_plugin);
            if (complex_plugin) {
                plan.count = await complex_plugin.calc_count(_count, plan.complex_input);
            }
            else {
                plan.count = _count;
            }
            plan.p_time = (p_time ? p_time : moment().format('YYYY-MM-DD HH:mm:ss'));
            plan.p_weight = p_weight;
            plan.m_time = (m_time ? m_time : moment().format('YYYY-MM-DD HH:mm:ss'));
            plan.m_weight = m_weight;
            if (seal_no) {
                plan.seal_no = seal_no;
            }
            await plan.save({ transaction: t });
            await this.rp_history_deliver(plan, (await rbac_lib.get_user_by_token(_token)).name, ticket_no);
            if (!plan.checkout_delay) {
                await this.close_a_plan(plan, _token, t);
            }
        }, false, existing_t, true);
    },
    manual_deliver_plan: async function (_plan, _token) {
        await this.rp_history_deliver(_plan, (await rbac_lib.get_user_by_token(_token)).name, "");
        if (!_plan.checkout_delay) {
            await this.close_a_plan(_plan, _token);
        }
    },
    checkout_plan: async function (_plan_id, token) {
        await this.action_in_plan(_plan_id, token, 2, async (plan, t) => {
            if (plan.checkout_delay && plan.status == 2 && plan.count != 0) {
                await this.close_a_plan(plan, token, t);
            }
            else {
                throw { err_msg: '无法结算' };
            }
        }, true);
    },
    validate_plan_action_permission: async function (plan, _token, _expect_status, allow_group_member_operate) {
        if (!plan) {
            throw { err_msg: '未找到计划' };
        }
        if (!plan.stuff) {
            throw { err_msg: '未找到货物' };
        }

        let opt_company = await rbac_lib.get_company_by_token(_token);
        let opt_user = await rbac_lib.get_user_by_token(_token);
        let company = plan.stuff.company;
        let has_permission = company && opt_company && opt_company.id == company.id;

        if (!has_permission && allow_group_member_operate && company && opt_company && opt_company.is_group === true && opt_user && company.parentGroupCompanyId === opt_company.id) {
            has_permission = await group_lib.user_has_member_data_access(opt_user.id, company.id, true);
        }

        if (!has_permission) {
            throw { err_msg: '无权限' };
        }
        if (_expect_status !== -1 && plan.status != _expect_status) {
            throw { err_msg: '计划状态错误' };
        }
    },
    run_action_in_plan: async function (_plan_id, _token, _expect_status, _action, force, t, allow_group_member_operate) {
        let plan = await util_lib.get_single_plan_by_id(_plan_id, t);
        if (force) {
            if (!plan) {
                throw { err_msg: '未找到计划' };
            }
            await _action(plan, t);
            return plan;
        }

        await this.validate_plan_action_permission(plan, _token, _expect_status, allow_group_member_operate);
        await _action(plan, t);
        return plan;
    },
    action_in_plan: async function (_plan_id, _token, _expect_status, _action, force = false, t = null, allow_group_member_operate = false) {
        const execute = async (tx) => {
            let plan = await this.run_action_in_plan(_plan_id, _token, _expect_status, _action, force, tx, allow_group_member_operate);
            if (plan) {
                this.mark_dup_info(plan.id);
            }
        };

        if (t) {
            await execute(t);
            return;
        }

        await db_opt.get_sq().transaction({ savepoint: true }, async (new_t) => {
            await execute(new_t);
        });
    },
    mark_dup_info: function (plan_id) {
        setImmediate(async () => {
            await db_opt.get_sq().transaction({ savepoint: true }, async (t) => {
                let full_plan = await util_lib.get_single_plan_by_id(plan_id, t);
                if (!full_plan.stuff.company.dup_not_permit) {
                    let resp = await this.checkDuplicatePlans(full_plan);
                    full_plan.dup_info = resp.message;
                    await full_plan.save();
                }
            });
        });
    },
    record_plan_history: async function (_plan, _operator, _action_type, _transation) {
        await _plan.createPlan_history({ time: moment().format('YYYY-MM-DD HH:mm:ss'), operator: _operator, action_type: _action_type }, _transation);
    },
    rp_history_checkin: async function (_plan) {
        await this.record_plan_history(_plan, _plan.driver.name, "排号")
    },
    rp_history_call: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, "叫号");
    },
    rp_history_driver_confirm: async function (_plan, is_confirm) {
        let action = is_confirm ? "司机确认出厂" : "司机取消确认出厂";
        await this.record_plan_history(_plan, _plan.driver.name, action);
    },
    rp_history_confirm_deliver: async function (_plan, _operator) {
        let content = "取消确认装卸货";
        if (_plan.confirmed) {
            content = "确认装卸货";
        }
        await this.record_plan_history(_plan, _operator, content);
    },
    rp_history_cancel_checkin: async function (_plan, _operator) {
        await util_lib.history_record_cancel_checkin(_plan, _operator);
    },
    rp_history_create: async function (_plan, _operator, transaction = undefined) {
        await this.record_plan_history(_plan, _operator, '创建', transaction);
    },
    rp_history_confirm: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '确认');
    },
    rp_history_pay: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '验款');
    },
    rp_history_enter: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '进厂');
    },
    rp_history_exit: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '撤销进厂');
    },
    rp_history_deliver: async function (_plan, _operator, _ticket_no) {
        if (_plan.count > 0) {
            if (!_plan.ticket_no || _plan.ticket_no.length == 0) {
                _plan.ticket_no = await this.generate_ticket_no(_plan, _ticket_no);
            }

            await _plan.save();
        }
        await wx_api_util.plan_scale_msg(_plan);
        await this.record_plan_history(_plan, _operator, '发车');
    },
    rp_history_checkout: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '结算');
        let plan = await util_lib.get_single_plan_by_id(_plan.id);
        let last_archive = await plan.getArchive_plan();
        if (last_archive) {
            await last_archive.destroy();
        }
        let content = plan.toJSON();
        content.sc_info = (await sc_lib.get_sc_status_by_plan(plan)).reqs;
        content.fc_info = (await fc_lib.get_all_fc_plan_table(plan));
        await plan.createArchive_plan({ content: JSON.stringify(content) });
    },
    rp_history_close: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '关闭');
        let plan = await util_lib.get_single_plan_by_id(_plan.id);
        await this.updateArchivePlan(plan);
    },
    updateArchivePlan: async function (plan) {
        let last_archive = await plan.getArchive_plan();
        if (last_archive) {
            await last_archive.destroy();
        }
        let content = plan.toJSON();
        content.sc_info = (await sc_lib.get_sc_status_by_plan(plan)).reqs;
        if (!content.company) {
            content.company = { name: '(司机选择)' };
        }
        await plan.createArchive_plan({ content: JSON.stringify(content) });
    },
    rp_history_cancel: async function (_plan, _operator) {
        await this.record_plan_history(_plan, _operator, '取消');
        let plan = await util_lib.get_single_plan_by_id(_plan.id);
        await this.updateArchivePlan(plan);
    },
    rp_history_price_change: async function (_plan, _operator, _new_price) {
        await this.record_plan_history(_plan, _operator, '价格变为:' + _new_price);
        await trade_lib.sync_linked_trade_order_price(_plan, _operator);
    },
    get_factory_recharge_notices: async function (company) {
        let ret = [];
        if (!company) {
            return ret;
        }
        const sq = db_opt.get_sq();
        const plans = await sq.models.plan.findAll({
            where: {
                companyId: company.id,
                is_buy: false,
                status: { [db_opt.Op.in]: [1, 2] },
            },
            include: [{
                model: sq.models.stuff,
                required: true,
                include: [{
                    model: sq.models.company,
                    required: true,
                    attributes: ['id', 'name'],
                }],
            }],
            order: [['id', 'ASC']],
        });
        const factory_groups = new Map();
        for (const plan of plans) {
            const factory = plan.stuff.company;
            if (!factory_groups.has(factory.id)) {
                factory_groups.set(factory.id, {
                    factory: { id: factory.id, name: factory.name },
                    pending_count: 0,
                    total_cost: 0,
                    priced_order_count: 0,
                });
            }
            const group = factory_groups.get(factory.id);
            const cost = Number(plan.unit_price) * Number(plan.stuff.expect_count);
            if (plan.status === 1) {
                group.pending_count++;
            }
            if (Number.isFinite(cost) && cost > 0) {
                group.total_cost += cost;
                group.priced_order_count++;
            }
        }
        for (const group of factory_groups.values()) {
            if (group.pending_count === 0 || group.priced_order_count === 0) {
                continue;
            }
            const contracts = await this.pick_sale_contracts_for_supply(
                await this.get_sale_contracts_for_buyer_and_supply_company(company.id, group.factory.id),
                group.factory.id
            );
            const balance = contracts.length === 1 ? Number(contracts[0].balance) : 0;
            const lack = Number((group.total_cost - balance).toFixed(2));
            if (lack <= 0) {
                continue;
            }
            const average_vehicle_cost = group.total_cost / group.priced_order_count;
            ret.push({
                factory: group.factory,
                vehicles: Math.ceil(lack / average_vehicle_cost),
            });
        }
        return ret;
    },
    calculate_plan_arrears: async function (plan, unit_price = null, transaction = null) {
        if (!plan || plan.is_buy || plan.status !== 1) {
            return { arrears: 0 };
        }
        const price_to_use = unit_price !== null ? unit_price : plan.unit_price;
        let contracts = await this.pick_sale_contracts_for_supply(
            await this.get_sale_contracts_for_buyer_and_supply_company(
                plan.company.id,
                plan.stuff.company.id,
                false,
                transaction
            ),
            plan.stuff.company.id,
            plan.stuffId,
        );
        let cur_balance = 0;
        if (contracts.length == 1) {
            cur_balance = contracts[0].balance;
        }
        let one_vehicle_cost = price_to_use * plan.stuff.expect_count;
        let already_prepaied_plans = await plan.company.getPlans({
            where: {
                [db_opt.Op.and]: [
                    { status: 2 },
                    { stuffId: plan.stuff.id }
                ]
            },
            ...(transaction && { transaction })
        });
        let already_verified_cash = 0;
        for (let single_plan of already_prepaied_plans) {
            already_verified_cash += single_plan.unit_price * plan.stuff.expect_count
        }
        let arrears = one_vehicle_cost - (cur_balance - already_verified_cash);
        return { arrears: Math.max(0, arrears) };
    },
    pri_change_stuff_price: async function (stuff, _new_price, _comment, _operator, _to_plan) {
        stuff.price = _new_price;
        await stuff.save();
        await stuff.createPrice_history(
            {
                time: moment().format('YYYY-MM-DD HH:mm:ss'),
                operator: _operator,
                comment: _comment,
                new_price: _new_price
            });
        if (_to_plan) {
            let plans = await stuff.getPlans({
                where: {
                    status: {
                        [db_opt.Op.ne]: 3
                    },
                    biddingItemId: null,
                }
            });
            let company_ids = [];
            const sq = db_opt.get_sq();
            for (let index = 0; index < plans.length; index++) {
                const element = plans[index];
                let target_unit_price = _new_price;
                let should_skip_update = false;
                // 按合同配置重算计划单价，严格遵循两条规则：
                // 1) 若存在合同维度物料单价（一客一价 contract_stuff_price），则保持原订单单价不变；
                // 2) 否则若合同绑定了优惠方案，则按 新物料价 + 方案delta 重算后写回；
                // 3) 以上都不命中时，沿用新物料价 _new_price。
                if (element && element.companyId) {
                    let contracts = await this.get_sale_contracts_for_buyer_and_supply_company(
                        element.companyId,
                        stuff.companyId
                    );
                    contracts = await this.pick_sale_contracts_for_supply(contracts, stuff.companyId, stuff.id);
                    if (contracts.length > 1) {
                        contracts.sort((a, b) => (b.id || 0) - (a.id || 0));
                    }
                    const picked_contract = contracts.length > 0 ? contracts[0] : null;
                    if (picked_contract) {
                        const override_price = await this.get_contract_stuff_price(picked_contract.id, stuff.id);
                        if (override_price) {
                            should_skip_update = true;
                        } else {
                            const scheme = await this.get_contract_discount_scheme_for_stuff(picked_contract, stuff.id);
                            if (scheme) {
                                target_unit_price = Number((Number(_new_price) + Number(scheme.delta_price)).toFixed(2));
                            }
                        }
                    }
                }
                if (should_skip_update) {
                    continue;
                }
                const [affected_rows] = await sq.models.plan.update(
                    { unit_price: target_unit_price },
                    {
                        where: {
                            id: element.id,
                            status: { [db_opt.Op.ne]: 3 },
                            biddingItemId: { [db_opt.Op.is]: null },
                        }
                    }
                );
                if (affected_rows === 0) {
                    continue;
                }
                const updated_plan = await util_lib.get_single_plan_by_id(element.id);
                await this.rp_history_price_change(updated_plan, _operator, target_unit_price);
                if (updated_plan.companyId && company_ids.indexOf(updated_plan.companyId) == -1) {
                    company_ids.push(updated_plan.companyId);
                }
            }
            for (let company_id of company_ids) {
                this.verify_pay_against_same_company(company_id);
            }
        }
    },

    change_stuff_price: async function (_stuff_id, _token, _new_price, _to_plan, _comment) {
        let sq = db_opt.get_sq();
        let company = await rbac_lib.get_company_by_token(_token);
        let stuff = await sq.models.stuff.findByPk(_stuff_id);
        let has_operate_permission = company && stuff && await company.hasStuff(stuff);
        if (!has_operate_permission && company && stuff && company.is_group === true) {
            const user = await rbac_lib.get_user_by_token(_token);
            const operate_company = await stuff.getCompany();
            if (user && operate_company && operate_company.parentGroupCompanyId === company.id) {
                has_operate_permission = await group_lib.user_has_member_data_access(user.id, operate_company.id, true);
            }
        }
        if (has_operate_permission) {
            await this.pri_change_stuff_price(stuff, _new_price, _comment, (await rbac_lib.get_user_by_token(_token)).name, _to_plan);
        }
        else {
            throw { err_msg: '无权限' };
        }
    },

    get_price_history: async function (_stuff_id, _token, _pageNo) {
        let sq = db_opt.get_sq();
        let stuff = await sq.models.stuff.findByPk(_stuff_id);
        let company = await rbac_lib.get_company_by_token(_token);
        let conditions = {
            order: [['id', 'DESC']],
            offset: _pageNo * 20,
            limit: 20,
        };
        if (!stuff || !company || !await company.hasStuff(stuff)) {
            throw { err_msg: '未找到货物' };
        }

        let rows = await stuff.getPrice_histories(conditions);
        let count = await stuff.countPrice_histories();
        return { rows: rows, count: count };
    },

    get_self_vehicle_pairs: async function (token, pageNo) {
        let rows = [];
        let company = await rbac_lib.get_company_by_token(token);
        let result = await company.getPlans({
            group: ['mainVehicleId', 'behindVehicleId', 'driverId'],
            offset: 20 * pageNo,
            limit: 20,
        });
        for (let index = 0; index < result.length; index++) {
            const element = result[index];
            let tmp = {};
            let main_vehicle = await element.getMain_vehicle()
            let behind_vehicle = await element.getBehind_vehicle();
            let driver = await element.getDriver();
            if (main_vehicle && behind_vehicle && driver) {
                tmp.driver_phone = driver.phone;
                tmp.main_vehicle_plate = main_vehicle.plate;
                tmp.behind_vehicle_plate = behind_vehicle.plate;
                tmp.driver_name = driver.name;
                rows.push(tmp);
            }
        }
        return { rows: rows, count: rows.length };
    },
    verify_plan_location: async function (plan, lat, lon) {
        let pos_lat = plan.stuff.company.pos_lat;
        let pos_lon = plan.stuff.company.pos_lon;
        let distance_limit = plan.stuff.company.distance_limit;
        if (distance_limit == 0) {
            return true;
        }
        // 将度数转换为弧度
        let deg2rad = function (deg) {
            return deg * (Math.PI / 180)
        }

        let R = 6371; // 地球半径，单位：公里
        let dLat = deg2rad(pos_lat - lat);
        let dLon = deg2rad(pos_lon - lon);
        let a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(deg2rad(lat)) * Math.cos(deg2rad(pos_lat)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2)
            ;
        let c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        let distance = R * c; // 距离，单位：公里

        // 检查距离是否在限制范围内
        return distance <= distance_limit;
    },
    get_wait_count: async function (plan) {
        let ret = 0;
        let stuff = await plan.getStuff();
        let sq = db_opt.get_sq();
        if (stuff) {
            ret = await stuff.countPlans({
                where: {
                    [db_opt.Op.and]: [
                        { call_time: null },
                        { register_time: { [db_opt.Op.ne]: null } },
                        { status: { [db_opt.Op.ne]: 3 } },
                        sq.where(sq.fn('TIMESTAMP', sq.col('register_time')), {
                            [db_opt.Op.lt]: sq.fn('TIMESTAMP', plan.register_time)
                        }),
                    ],
                }
            })
        }
        return ret;
    },
    get_wait_que: async function (pageNo, token, include_license = false, only_show_uncalled = false) {
        let sq = db_opt.get_sq();
        let stuff_array = [0];
        let company = await rbac_lib.get_company_by_token(token);
        if (company) {
            let tmp = await company.getStuff();
            for (let index = 0; index < tmp.length; index++) {
                const element = tmp[index];
                stuff_array.push(element.id);
            }
        }
        let cond = {
            [db_opt.Op.and]: [
                { status: { [db_opt.Op.ne]: 3 } },
                { count: 0 },
                {
                    stuffId: {
                        [db_opt.Op.in]: stuff_array
                    }
                }
            ],
        };
        if (!include_license) {
            cond[db_opt.Op.and].push(
                { register_time: { [db_opt.Op.ne]: null } },
            );
        }
        if (only_show_uncalled) {
            cond[db_opt.Op.and].push(
                { call_time: null },
            );
        }
        let plans = await sq.models.plan.findAll({
            where: cond,
            order: [
                [sq.literal('register_time IS NULL'), 'ASC'], // 有 register_time 的记录排在前面
                [sq.fn('TIMESTAMP', sq.col('register_time')), 'ASC'], // 按 register_time 升序排列
                ['id', 'DESC'] // 按 id 降序排列
            ],
            offset: pageNo * 20,
            limit: 20,
            include: util_lib.plan_detail_include(),
        });
        let count = await sq.models.plan.count({
            where: cond,
        });
        for (let index = 0; index < plans.length; index++) {
            const element = plans[index];
            // 未进厂不需要一次重，避免对排队列表逐条打外部称重接口拖慢
            if (element.enter_time && element.stuff && !element.stuff.manual_weight) {
                element.p_weight = await hook_plan('get_p_weight', element);
            }
            let complex_plugin = await all_plugin.get_plugin_by_name(element.stuff.complex_plugin);
            if (complex_plugin) {
                element.complex_input_metas = JSON.stringify(complex_plugin.input_metas);
            }
        }
        return { rows: plans, count: count };
    },
    check_if_never_checkin: async function (driver) {
        let ret = false;
        let checkin_count = await driver.countPlans({
            where: {
                [db_opt.Op.and]: [
                    { status: { [db_opt.Op.ne]: 3 } },
                    { count: 0 },
                    { register_time: { [db_opt.Op.ne]: null } },
                ],
            }
        });
        if (checkin_count == 0) {
            ret = true;
        }
        return ret;
    },
    batch_confirm: async function (body, token, is_buy = false) {
        let err_msg = '';
        await db_opt.get_sq().transaction({ savepoint: true }, async (t) => {
            let company = await rbac_lib.get_company_by_token(token);
            let all_plans = [];
            let pageNo = 0;
            while (true) {
                let tmp = await this.search_sold_plans(company, pageNo, body, is_buy);
                all_plans = all_plans.concat(tmp.rows);
                pageNo++;
                if (tmp.rows.length <= 0) {
                    break;
                }
            }
            for (let index = 0; index < all_plans.length; index++) {
                const element = all_plans[index];
                try {
                    await this.confirm_single_plan(element.id, token);
                } catch (error) {
                    err_msg += (error?.err_msg ?? error?.message ?? String(error)) + '\n';
                    throw error instanceof Error ? error : create_api_error(error?.err_msg ?? String(error));
                }
            }
        });
        return err_msg;
    },
    plan_call_vehicle: async function (plan_id, token) {
        await this.action_in_plan(plan_id, token, -1, async (plan, t) => {
            let expect_status = 2;
            if (plan.is_buy) {
                expect_status = 1;
            }
            if (expect_status != plan.status) {
                throw { err_msg: '计划状态错误' };
            }
            if (plan.register_time && plan.register_time.length > 0) {
                if (plan.enter_time && plan.enter_time.length > 0) {
                    throw { err_msg: '已经进厂' };
                }
                await field_lib.handle_call_vehicle(plan);
            }
            else {
                throw { err_msg: '未签到' };
            }
        });
    },
    buildTimeCondition(body, sq) {
        let conditions = [];

        if (body.m_start_time && body.m_end_time) {
            const build_single_weight_time_cond = (field_name) => {
                return {
                    [db_opt.Op.and]: [
                        sq.where(sq.fn('TIMESTAMP', sq.col(field_name)), {
                            [db_opt.Op.gte]: sq.fn('TIMESTAMP', body.m_start_time)
                        }),
                        sq.where(sq.fn('TIMESTAMP', sq.col(field_name)), {
                            [db_opt.Op.lte]: sq.fn('TIMESTAMP', body.m_end_time)
                        }),
                    ]
                };
            };

            const m_time_cond = build_single_weight_time_cond('m_time');
            const p_time_cond = build_single_weight_time_cond('p_time');

            if (body.weight_time_type === 'first') {
                conditions = [p_time_cond];
            } else if (body.weight_time_type === 'second') {
                conditions = [m_time_cond];
            } else {
                conditions = [{
                    [db_opt.Op.or]: [m_time_cond, p_time_cond]
                }];
            }
        } else {
            conditions = [
                sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                    [db_opt.Op.gte]: sq.fn('TIMESTAMP', body.start_time)
                }),
                sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                    [db_opt.Op.lte]: sq.fn('TIMESTAMP', body.end_time)
                }),
            ];
        }

        return conditions;
    },
    filter_plan4user: async function (body, token, is_buy = false) {
        let sq = db_opt.get_sq();
        let user = await rbac_lib.get_user_by_token(token);
        let buyer_company = await rbac_lib.get_company_by_token(token);
        if (!user || !buyer_company) {
            return [];
        }

        let cond = {
            [db_opt.Op.and]: this.buildTimeCondition(body, sq),
            companyId: buyer_company.id,
        };
        let order = this.default_export_sort(sq);
        if (is_buy) {
            cond.is_buy = true;
        }
        else {
            cond.is_buy = false;
        }
        if (body.only_finished) {
            cond.status = 3;
            cond.manual_close = false;
        }
        if (body.stuff_id) {
            cond.stuffId = body.stuff_id;
        }

        const authorized_sale_company_ids = await this.get_authorized_counterparty_company_ids_for_user(user.id, buyer_company.id, is_buy);
        let authorized_stuff_ids = [];
        if (authorized_sale_company_ids.length > 0) {
            let authorized_stuff_where = {
                companyId: {
                    [db_opt.Op.in]: authorized_sale_company_ids,
                }
            };
            if (body.stuff_id) {
                authorized_stuff_where.id = body.stuff_id;
            }
            const authorized_stuff = await sq.models.stuff.findAll({
                attributes: ['id'],
                where: authorized_stuff_where,
            });
            authorized_stuff_ids = authorized_stuff.map((item) => item.id);
        }
        const or_condition = [{ rbacUserId: user.id }];
        if (authorized_stuff_ids.length > 0) {
            or_condition.push({
                stuffId: {
                    [db_opt.Op.in]: authorized_stuff_ids,
                },
            });
        }
        cond[db_opt.Op.and].push({
            [db_opt.Op.or]: or_condition,
        });

        return await sq.models.plan.findAll({ where: cond, order: order, include: util_lib.plan_detail_include() });
    },
    default_export_sort: function (sq) {
        const order = [
            [sq.fn('TIMESTAMP', sq.col('plan_time')), 'ASC'],
            ['ticket_no', 'ASC'],
            [sq.fn('TIMESTAMP', sq.col('m_time')), 'ASC'],
            [sq.fn('TIMESTAMP', sq.col('p_time')), 'ASC']
        ];
        return order;
    },
    filter_plan4manager: async function (body, token, is_buy = false) {
        let sq = db_opt.get_sq();
        let cond = {
            [db_opt.Op.and]: this.buildTimeCondition(body, sq),
        };
        let order = this.default_export_sort(sq);
        const scope_company = await group_lib.resolve_stat_company(token, body.stat_context_company_id);
        if (!scope_company) {
            return [];
        }
        const home_company = await rbac_lib.get_company_by_token(token);
        const user = await rbac_lib.get_user_by_token(token);
        const stuff_ids = await this.get_stuff_ids_for_stat_scope(scope_company, home_company, user, body.stuff_id);
        if (stuff_ids.length === 0) {
            return [];
        }
        cond.stuffId = stuff_ids.length === 1 ? stuff_ids[0] : { [db_opt.Op.in]: stuff_ids };
        if (body.company_id) {
            cond.companyId = body.company_id
        }
        if (body.only_finished) {
            cond.status = 3;
            cond.manual_close = false;
        }
        if (is_buy) {
            cond.is_buy = true;
        }
        else {
            cond.is_buy = false;
        }

        return await sq.models.plan.findAll({ where: cond, order: order, include: util_lib.plan_detail_include() });
    },
    place_hold: function (input, holder) {
        if (input == undefined) {
            return holder
        }
        else {
            return input
        }
    },
    make_file_by_plans: async function (plans, columns_defined, token) {
        const home_company = token ? await rbac_lib.get_company_by_token(token) : null;
        const include_supply_company = !!(home_company && home_company.is_group);
        let json = [];
        let unifiedDecimalPlaces = 2;
        let totalOrders = 0;
        let totalLoad = 0;
        let totalPriceSum = 0;
        for (let index = 0; index < plans.length; index++) {
            const element = plans[index];
            const dp = element.stuff?.second_unit_decimal ?? 2;
            if (dp > unifiedDecimalPlaces) {
                unifiedDecimalPlaces = dp;
            }
            const countVal = this.place_hold(element.count, 0);
            const unitPriceVal = this.place_hold(element.unit_price, 0);
            const totalPriceVal = unitPriceVal * countVal;

            totalOrders++;
            totalLoad += countVal;
            totalPriceSum += totalPriceVal;
            json.push({
                create_company: this.place_hold(element.company, { name: '(司机选择)' }).name,
                accept_company: include_supply_company
                    ? (home_company.name || element.stuff?.company?.name || '')
                    : element.stuff.company.name,
                stuff_name: element.stuff.name,
                plan_time: element.plan_time,
                ticket_no: element.ticket_no,
                m_time: element.m_time,
                p_time: element.p_time,
                mv: (element.main_vehicle ? element.main_vehicle.plate : ''),
                bv: (element.behind_vehicle ? element.behind_vehicle.plate : ''),
                driver_name: element.driver.name,
                driver_phone: element.driver.phone,
                p_weight: this.place_hold(element.p_weight, 0),
                m_weight: this.place_hold(element.m_weight, 0),
                count: this.place_hold(element.count),
                enter_count: this.place_hold(element.enter_count, 0),
                unit_price: element.unit_price,
                total_price: this.place_hold(element.unit_price, 0) * this.place_hold(element.count, 0),
                seal_no: element.seal_no,
                drop_address: element.drop_address,
                fapiao_delivered: element.fapiao_delivered ? '是' : '否',
                comment: element.comment,
                delegate: element.delegate ? element.delegate.name : '',
                subsidy_price: this.place_hold(element.subsidy_price, 0),
                subsidy_total_price: this.place_hold(element.subsidy_price, 0) * this.place_hold(element.count, 0),
                subsidy_discount: (this.place_hold(element.subsidy_price, element.unit_price) / element.unit_price * 10).toFixed(1),
                second_unit: this.place_hold(element.stuff.second_unit, ''),
                drop_take_zone_name: element.drop_take_zone_name,
                king_dee_comment: element.king_dee_comment,
                second_value: (() => {
                    const coefficient = this.place_hold(element.stuff.coefficient, 2);
                    const value = coefficient * element.count;
                    if (!element.stuff.second_unit) {
                        return value.toFixed(2);
                    }
                    return value.toFixed(dp);
                })(),
                plan_counts: countVal,
                total_orders: totalOrders,
                ...(include_supply_company ? { supply_company: element.stuff?.company?.name || '' } : {}),
                dispatch_company: element.dispatch_config ? element.dispatch_config.ticket_title : ''
            });
        }
        let columns = [{
            header: '下单公司',
            key: 'create_company',
        }, {
            header: '接单公司',
            key: 'accept_company',
        }, {
            header: '计划时间',
            key: 'plan_time',
        }, {
            header: '过皮时间',
            key: 'p_time',
        }, {
            header: '过毛时间',
            key: 'm_time',
        }, {
            header: '主车号',
            key: 'mv',
        }, {
            header: '挂车号',
            key: 'bv',
        }, {
            header: '司机姓名',
            key: 'driver_name',
        }, {
            header: '司机电话',
            key: 'driver_phone',
        }, {
            header: '皮重',
            key: 'p_weight',
        }, {
            header: '毛重',
            key: 'm_weight',
        }, {
            header: '装车量',
            key: 'count',
        }, {
            header: '进厂前装车量',
            key: 'enter_count',
        }, {
            header: '单价',
            key: 'unit_price',
        }, {
            header: '总价',
            key: 'total_price',
        }, {
            header: '铅封号',
            key: 'seal_no',
        }, {
            header: '磅单号',
            key: 'ticket_no',
        }, {
            header: '物料名',
            key: 'stuff_name',
        }, {
            header: '卸货地址',
            key: 'drop_address',
        }, {
            header: '发票已开?',
            key: 'fapiao_delivered',
        }, {
            header: '备注',
            key: 'comment',
        }, {
            header: '装卸区域',
            key: 'drop_take_zone_name'
        }, {
            header: '代理公司',
            key: 'delegate'
        }, {
            header: '打折后单价',
            key: 'subsidy_price'
        }, {
            header: '打折后总价',
            key: 'subsidy_total_price'
        }, {
            header: '打折数',
            key: 'subsidy_discount'
        }, {
            header: '第二单位',
            key: 'second_unit'
        }, {
            header: '第二单位装卸量',
            key: 'second_value'
        }, {
            header: '金蝶星辰同步信息',
            key: 'king_dee_comment'
        }, {
            header: '分劈公司',
            key: 'dispatch_company'
        }];
        if (include_supply_company) {
            columns.splice(2, 0, {
                header: '货源公司',
                key: 'supply_company',
            });
        }
        let workbook = new ExcelJS.Workbook();
        let worksheet = workbook.addWorksheet('Plans');
        if (columns_defined) {
            let cols = columns_defined;
            if (!include_supply_company) {
                cols = cols.filter((item) => item.name !== 'supply_company');
            }
            worksheet.columns = cols.map((item) => {
                return {
                    header: item.label,
                    key: item.name,
                }
            })
        }
        else {
            worksheet.columns = columns;
        }
        worksheet.addRows(json);
        worksheet.addRow({
            create_company: `合计:共${totalOrders}单`,
            count: totalLoad,
            total_price: totalPriceSum,
        })
        const lastRow = worksheet.lastRow;
        lastRow.font = { bold: true, color: { argb: 'FFFF0000' }, };
        if (worksheet.columns.some((column) => column && column.key === 'count')) {
            lastRow.getCell('count').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'total_price')) {
            lastRow.getCell('total_price').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'p_weight')) {
            worksheet.getColumn('p_weight').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'm_weight')) {
            worksheet.getColumn('m_weight').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'count')) {
            worksheet.getColumn('count').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'enter_count')) {
            worksheet.getColumn('enter_count').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'unit_price')) {
            worksheet.getColumn('unit_price').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'total_price')) {
            worksheet.getColumn('total_price').numFmt = '0.00';
        }
        if (worksheet.columns.some((column) => column && column.key === 'second_value')) {
            worksheet.getColumn('second_value').numFmt = `0.${'0'.repeat(unifiedDecimalPlaces)}`;
        }

        let file_name = '/uploads/plans' + uuid.v4() + '.xlsx';
        await workbook.xlsx.writeFile('/database' + file_name);
        return file_name;
    },
    make_exe_rate_file: async function (body, token) {
        let plans = await this.filter_plan4manager(body, token, false);
        let workbook = new ExcelJS.Workbook();
        let worksheet = workbook.addWorksheet('执行率');
        let er = [];
        let plan_is_confirmd = (plan) => {
            let ret = false;
            for (let index = 0; index < plan.plan_histories.length; index++) {
                const element = plan.plan_histories[index];
                if (element.action_type == '确认') {
                    ret = true;
                    break;
                }
            }
            return ret;
        };
        let plan_is_finish = (plan) => {
            return plan.count > 0;
        }
        let find_er_node = (date) => {
            let ret = undefined;
            for (let index = 0; index < er.length; index++) {
                const element = er[index];
                if (element.plan_time == date) {
                    ret = element;
                    break;
                }
            }
            return ret;
        };
        let total_company = [];
        let company_exist = (company_name) => {
            let ret = false;
            for (let index = 0; index < total_company.length; index++) {
                const element = total_company[index];
                if (element == company_name) {
                    ret = true;
                    break;
                }
            }
            return ret;
        };
        plans.forEach(ele => {
            let target_node = find_er_node(ele.plan_time);
            if (!target_node) {
                target_node = { plan_time: ele.plan_time };
                er.push(target_node);
            }
            if (company_exist(ele.company.name) == false) {
                total_company.push(ele.company.name);
            }
            if (target_node[ele.company.name + 'confirm'] == undefined) {
                target_node[ele.company.name + 'confirm'] = 0;
                target_node[ele.company.name + 'finish'] = 0;
                target_node[ele.company.name + 'rate'] = 0;
            }
            if (plan_is_confirmd(ele)) {
                target_node[ele.company.name + 'confirm']++;
            }
            if (plan_is_finish(ele)) {
                target_node[ele.company.name + 'finish']++;
            }
            if (target_node[ele.company.name + 'confirm'] > 0) {
                target_node[ele.company.name + 'rate'] = ((target_node[ele.company.name + 'finish'] / target_node[ele.company.name + 'confirm']) * 100).toFixed(2) + '%';
            }
        });
        let top_er = { plan_time: '' };
        let columns = [{
            header: '日期',
            key: 'plan_time',
        }];
        total_company.forEach(ele => {
            columns.push({
                header: ele,
                key: ele + 'confirm',
            });
            top_er[ele + 'confirm'] = '计划数';
            columns.push({
                header: ele,
                key: ele + 'finish',
            });
            top_er[ele + 'finish'] = '完成数';
            columns.push({
                header: ele,
                key: ele + 'rate',
            });
            top_er[ele + 'rate'] = '执行率';
        });
        worksheet.columns = columns;
        er.unshift(top_er);
        worksheet.addRows(er);
        for (let index = 0; index < total_company.length; index++) {
            worksheet.mergeCells(1, index * 3 + 2, 1, index * 3 + 4);
        }
        let file_name = '/uploads/rates' + uuid.v4() + '.xlsx';
        await workbook.xlsx.writeFile('/database' + file_name);
        return file_name;
    },
    make_sale_summary_file: async function (body, token) {
        const sq = db_opt.get_sq();
        const report_start = moment(body.start_time, 'YYYY-MM-DD').startOf('day');
        const report_end = moment(body.end_time, 'YYYY-MM-DD').endOf('day');
        if (!report_start.isValid() || !report_end.isValid() || report_end.isBefore(report_start)) {
            throw { err_msg: '导出时间范围错误' };
        }

        const year_start = report_start.clone().startOf('year');
        const context_company = await this.resolve_sale_contract_context_company(token, body.stat_context_company_id, false);
        if (!context_company) {
            throw { err_msg: '无权限' };
        }
        const contract_owner_id = await this.get_sale_contract_owner_company_id(context_company.id);
        const contract_owner = contract_owner_id
            ? await sq.models.company.findByPk(contract_owner_id)
            : context_company;
        if (!contract_owner) {
            throw { err_msg: '无权限' };
        }

        const contracts = await contract_owner.getSale_contracts({
            include: [{ model: sq.models.company, as: 'buy_company' }],
            order: [['id', 'ASC']],
        });

        const summary_by_customer = new Map();
        contracts.forEach((contract) => {
            if (!contract.buyCompanyId) {
                return;
            }
            const key = contract.buyCompanyId;
            const exist = summary_by_customer.get(key) || {
                customer_code: '',
                customer_name: contract.buy_company ? contract.buy_company.name : '',
                month_begin_balance: 0,
                month_prepayment: 0,
                month_sale_count: 0,
                month_sale_amount: 0,
                month_end_balance: 0,
                year_begin_balance: 0,
                year_prepayment: 0,
                year_sale_count: 0,
                year_sale_amount: 0,
                contract_count: 0,
            };
            if (!exist.customer_code && contract.customer_code) {
                exist.customer_code = contract.customer_code;
            }
            if (!exist.customer_name && contract.buy_company) {
                exist.customer_name = contract.buy_company.name;
            }
            exist.contract_count += 1;
            summary_by_customer.set(key, exist);
        });

        const contract_ids = contracts.map((item) => item.id);
        if (contract_ids.length > 0) {
            const histories = await sq.models.balance_history.findAll({
                where: {
                    contractId: { [db_opt.Op.in]: contract_ids },
                },
                attributes: ['contractId', 'time', 'cash_increased', 'operator', 'comment'],
                order: [['id', 'ASC']],
                raw: true,
            });
            const history_map = new Map();
            histories.forEach((row) => {
                if (!history_map.has(row.contractId)) {
                    history_map.set(row.contractId, []);
                }
                history_map.get(row.contractId).push(row);
            });

            const start_prev = report_start.clone().subtract(1, 'seconds');
            const year_start_prev = year_start.clone().subtract(1, 'seconds');
            contracts.forEach((contract) => {
                const key = contract.buyCompanyId;
                const node = summary_by_customer.get(key);
                if (!node) {
                    return;
                }
                const history_list = history_map.get(contract.id) || [];
                let sum_after_month_start = 0;
                let sum_after_report_end = 0;
                let sum_after_year_start = 0;
                let month_prepayment = 0;
                let year_prepayment = 0;
                history_list.forEach((history) => {
                    const history_time = moment(history.time);
                    if (!history_time.isValid()) {
                        return;
                    }
                    const delta = Number(history.cash_increased) || 0;
                    if (history_time.isAfter(start_prev)) {
                        sum_after_month_start += delta;
                    }
                    if (history_time.isAfter(report_end)) {
                        sum_after_report_end += delta;
                    }
                    if (history_time.isAfter(year_start_prev)) {
                        sum_after_year_start += delta;
                    }
                    if (history_time.isBetween(report_start, report_end, undefined, '[]') && is_manual_recharge_history(history)) {
                        month_prepayment += delta;
                    }
                    if (history_time.isBetween(year_start, report_end, undefined, '[]') && is_manual_recharge_history(history)) {
                        year_prepayment += delta;
                    }
                });
                const current_balance = Number(contract.balance) || 0;
                node.month_begin_balance += current_balance - sum_after_month_start;
                node.month_end_balance += current_balance - sum_after_report_end;
                node.year_begin_balance += current_balance - sum_after_year_start;
                node.month_prepayment += month_prepayment;
                node.year_prepayment += year_prepayment;
            });
        }

        const stuff_ids = await this.get_stuff_ids_for_stat_scope(
            context_company,
            await rbac_lib.get_company_by_token(token),
            await rbac_lib.get_user_by_token(token),
            null
        );
        if (stuff_ids.length > 0) {
            const plan_where = {
                is_buy: false,
                stuffId: { [db_opt.Op.in]: stuff_ids },
                [db_opt.Op.and]: [
                    sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                        [db_opt.Op.gte]: sq.fn('TIMESTAMP', year_start.format('YYYY-MM-DD HH:mm:ss'))
                    }),
                    sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                        [db_opt.Op.lte]: sq.fn('TIMESTAMP', report_end.format('YYYY-MM-DD HH:mm:ss'))
                    }),
                ],
            };
            const plans = await sq.models.plan.findAll({
                where: plan_where,
                include: [{ model: sq.models.company, paranoid: false }],
            });
            plans.forEach((plan) => {
                const customer_id = plan.companyId;
                if (!customer_id) {
                    return;
                }
                if (!summary_by_customer.has(customer_id)) {
                    summary_by_customer.set(customer_id, {
                        customer_code: '',
                        customer_name: plan.company ? plan.company.name : '',
                        month_begin_balance: 0,
                        month_prepayment: 0,
                        month_sale_count: 0,
                        month_sale_amount: 0,
                        month_end_balance: 0,
                        year_begin_balance: 0,
                        year_prepayment: 0,
                        year_sale_count: 0,
                        year_sale_amount: 0,
                        contract_count: 0,
                    });
                }
                const node = summary_by_customer.get(customer_id);
                const plan_time = moment(plan.plan_time);
                if (!plan_time.isValid()) {
                    return;
                }
                const count = Number(plan.count) || 0;
                const amount = count * (Number(plan.unit_price) || 0);
                if (plan_time.isBetween(report_start, report_end, undefined, '[]')) {
                    node.month_sale_count += count;
                    node.month_sale_amount += amount;
                }
                if (plan_time.isBetween(year_start, report_end, undefined, '[]')) {
                    node.year_sale_count += count;
                    node.year_sale_amount += amount;
                }
            });
        }

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('客户总销售汇总表');
        const total_columns = 14;

        worksheet.addRow([context_company.name || '']);
        worksheet.addRow([`${body.start_time} ~ ${body.end_time}客户总销售汇总表`]);
        worksheet.addRow([
            '客户编码', '客户名称', '期初预收款余额', '本月预收款', '本月销售', '', '', '月末预收款余额',
            '年初预收款余额', '本年累计预收款', '本年累计销售', '', '', '年末预收款余额'
        ]);
        worksheet.addRow([
            '', '', '', '', '销售数量', '单价', '销售额', '', '', '', '销售数量', '单价', '销售额', ''
        ]);

        worksheet.mergeCells(1, 1, 1, total_columns);
        worksheet.mergeCells(2, 1, 2, total_columns);
        worksheet.mergeCells(3, 1, 4, 1);
        worksheet.mergeCells(3, 2, 4, 2);
        worksheet.mergeCells(3, 3, 4, 3);
        worksheet.mergeCells(3, 4, 4, 4);
        worksheet.mergeCells(3, 5, 3, 7);
        worksheet.mergeCells(3, 8, 4, 8);
        worksheet.mergeCells(3, 9, 4, 9);
        worksheet.mergeCells(3, 10, 4, 10);
        worksheet.mergeCells(3, 11, 3, 13);
        worksheet.mergeCells(3, 14, 4, 14);

        const rows = Array.from(summary_by_customer.values()).sort((a, b) => {
            return (a.customer_name || '').localeCompare((b.customer_name || ''), 'zh-Hans-CN');
        });
        const total = {
            month_begin_balance: 0,
            month_prepayment: 0,
            month_sale_count: 0,
            month_sale_amount: 0,
            month_end_balance: 0,
            year_begin_balance: 0,
            year_prepayment: 0,
            year_sale_count: 0,
            year_sale_amount: 0,
        };
        rows.forEach((item) => {
            const month_unit_price = item.month_sale_count > 0 ? item.month_sale_amount / item.month_sale_count : 0;
            const year_unit_price = item.year_sale_count > 0 ? item.year_sale_amount / item.year_sale_count : 0;
            worksheet.addRow([
                item.customer_code || '',
                item.customer_name || '',
                item.month_begin_balance,
                item.month_prepayment,
                item.month_sale_count,
                month_unit_price,
                item.month_sale_amount,
                item.month_end_balance,
                item.year_begin_balance,
                item.year_prepayment,
                item.year_sale_count,
                year_unit_price,
                item.year_sale_amount,
                item.month_end_balance,
            ]);
            total.month_begin_balance += item.month_begin_balance;
            total.month_prepayment += item.month_prepayment;
            total.month_sale_count += item.month_sale_count;
            total.month_sale_amount += item.month_sale_amount;
            total.month_end_balance += item.month_end_balance;
            total.year_begin_balance += item.year_begin_balance;
            total.year_prepayment += item.year_prepayment;
            total.year_sale_count += item.year_sale_count;
            total.year_sale_amount += item.year_sale_amount;
        });
        const total_month_unit_price = total.month_sale_count > 0 ? total.month_sale_amount / total.month_sale_count : 0;
        const total_year_unit_price = total.year_sale_count > 0 ? total.year_sale_amount / total.year_sale_count : 0;
        const total_row = worksheet.addRow([
            '',
            '合计',
            total.month_begin_balance,
            total.month_prepayment,
            total.month_sale_count,
            total_month_unit_price,
            total.month_sale_amount,
            total.month_end_balance,
            total.year_begin_balance,
            total.year_prepayment,
            total.year_sale_count,
            total_year_unit_price,
            total.year_sale_amount,
            total.month_end_balance,
        ]);
        total_row.font = { bold: true };

        worksheet.eachRow((row, row_number) => {
            row.eachCell((cell) => {
                cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
                if (row_number <= 4) {
                    cell.font = { bold: true };
                }
            });
        });

        [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].forEach((index) => {
            worksheet.getColumn(index).numFmt = '0.00';
        });
        worksheet.getColumn(1).numFmt = undefined;
        worksheet.getColumn(2).numFmt = undefined;

        const file_name = '/uploads/sale_summary' + uuid.v4() + '.xlsx';
        await workbook.xlsx.writeFile('/database' + file_name);
        return file_name;
    },
    make_customer_statement_file: async function (body, token) {
        const sq = db_opt.get_sq();
        const report_start = moment(body.start_time, 'YYYY-MM-DD').startOf('day');
        const report_end = moment(body.end_time, 'YYYY-MM-DD').endOf('day');
        if (!report_start.isValid() || !report_end.isValid() || report_end.isBefore(report_start)) {
            throw { err_msg: '导出时间范围错误' };
        }

        const customer_id = Number(body.company_id);
        if (!Number.isFinite(customer_id) || customer_id <= 0) {
            throw { err_msg: '请选择客户' };
        }

        const owner_company = await this.resolve_sale_contract_context_company(token, body.stat_context_company_id, false);
        if (!owner_company) {
            throw create_api_error('无权限');
        }

        const contracts = await this.get_sale_contracts_for_buyer_and_supply_company(customer_id, owner_company.id);
        if (contracts.length === 0) {
            throw { err_msg: '该客户不存在可用销售合同' };
        }
        const customer = await sq.models.company.findByPk(customer_id);
        if (!customer) {
            throw { err_msg: '客户不存在' };
        }

        const contract_ids = contracts.map((item) => item.id);
        const history_rows = await sq.models.balance_history.findAll({
            where: {
                contractId: { [db_opt.Op.in]: contract_ids },
            },
            attributes: ['id', 'contractId', 'time', 'operator', 'comment', 'cash_increased'],
            order: [['id', 'ASC']],
            raw: true,
        });
        const start_prev = report_start.clone().subtract(1, 'seconds');
        const report_start_text = report_start.format('YYYY-MM-DD HH:mm:ss');
        const report_start_date = report_start.format('YYYY-MM-DD');
        const report_end_date = report_end.format('YYYY-MM-DD');
        const period_histories = history_rows.filter((history) => {
            const parsed = parse_history_time_with_fallback(history.time);
            const in_period = parsed.valid
                ? parsed.moment_time.isBetween(report_start, report_end, undefined, '[]')
                : (parsed.date_key >= report_start_date && parsed.date_key <= report_end_date);
            return in_period && (Number(history.cash_increased) || 0) !== 0;
        });

        const home_company = await rbac_lib.get_company_by_token(token);
        const user = await rbac_lib.get_user_by_token(token);
        let stuff_ids = await this.get_stuff_ids_for_stat_scope(owner_company, home_company, user, null);
        if (stuff_ids.length > 0) {
            const filtered_stuff_rows = await sq.models.stuff.findAll({
                where: {
                    id: { [db_opt.Op.in]: stuff_ids },
                    use_for_buy: false,
                },
                attributes: ['id'],
            });
            stuff_ids = filtered_stuff_rows.map((item) => item.id);
        }

        const valid_history_times = period_histories
            .map((history) => parse_history_time_with_fallback(history.time))
            .filter((parsed) => parsed.valid)
            .map((parsed) => parsed.moment_time);
        let plan_histories = [];
        const time_tolerance_seconds = 10;
        if (valid_history_times.length > 0 && stuff_ids.length > 0) {
            const query_start = moment.min(...valid_history_times).clone().subtract(time_tolerance_seconds, 'seconds');
            const query_end = moment.max(...valid_history_times).clone().add(time_tolerance_seconds, 'seconds');
            plan_histories = await sq.models.plan_history.findAll({
                where: {
                    time: {
                        [db_opt.Op.between]: [
                            query_start.format('YYYY-MM-DD HH:mm:ss'),
                            query_end.format('YYYY-MM-DD HH:mm:ss'),
                        ],
                    },
                    [db_opt.Op.or]: [
                        { action_type: '结算' },
                        { action_type: { [db_opt.Op.like]: '回退结算%' } },
                    ],
                },
                attributes: ['id', 'time', 'action_type', 'planId'],
                include: [{
                    model: sq.models.plan,
                    required: true,
                    where: {
                        is_buy: false,
                        companyId: customer_id,
                        stuffId: { [db_opt.Op.in]: stuff_ids },
                    },
                    include: [
                        { model: sq.models.stuff, paranoid: false },
                        { model: sq.models.vehicle, as: 'main_vehicle', paranoid: false },
                        { model: sq.models.vehicle, as: 'behind_vehicle', paranoid: false },
                    ],
                }],
                order: [['id', 'ASC']],
            });
        }

        const match_candidates = [];
        period_histories.forEach((history) => {
            const parsed_history_time = parse_history_time_with_fallback(history.time);
            if (!parsed_history_time.valid) {
                return;
            }
            const delta = Number(history.cash_increased) || 0;
            const target_amount = Math.abs(delta);
            const expect_rollback = delta > 0;
            plan_histories.forEach((plan_history) => {
                const parsed_plan_time = parse_history_time_with_fallback(plan_history.time);
                const plan = plan_history.plan;
                const plan_amount = Math.abs((Number(plan.count) || 0) * (Number(plan.unit_price) || 0));
                const is_rollback = (plan_history.action_type || '').startsWith('回退结算');
                if (is_rollback !== expect_rollback || !parsed_plan_time.valid || Math.abs(target_amount - plan_amount) >= 0.01) {
                    return;
                }
                const distance = Math.abs(parsed_history_time.moment_time.diff(parsed_plan_time.moment_time, 'seconds'));
                if (distance <= time_tolerance_seconds) {
                    match_candidates.push({ history, plan_history, distance });
                }
            });
        });
        match_candidates.sort((a, b) => a.distance - b.distance
            || a.history.id - b.history.id
            || a.plan_history.id - b.plan_history.id);

        const matched_order_by_history = new Map();
        const used_balance_history_ids = new Set();
        const used_plan_history_ids = new Set();
        match_candidates.forEach((candidate) => {
            if (used_balance_history_ids.has(candidate.history.id) || used_plan_history_ids.has(candidate.plan_history.id)) {
                return;
            }
            used_balance_history_ids.add(candidate.history.id);
            used_plan_history_ids.add(candidate.plan_history.id);
            matched_order_by_history.set(candidate.history.id, {
                plan: candidate.plan_history.plan,
                is_rollback: (candidate.plan_history.action_type || '').startsWith('回退结算'),
            });
        });

        const history_by_contract = new Map();
        history_rows.forEach((history) => {
            if (!history_by_contract.has(history.contractId)) {
                history_by_contract.set(history.contractId, []);
            }
            history_by_contract.get(history.contractId).push(history);
        });
        // 期初=报表开始时刻的合同余额（与余额明细表一致）。
        let opening_balance = 0;
        contracts.forEach((contract) => {
            const list = history_by_contract.get(contract.id) || [];
            let sum_after_start = 0;
            list.forEach((history) => {
                const parsed = parse_history_time_with_fallback(history.time);
                const in_after_start = parsed.valid
                    ? parsed.moment_time.isAfter(start_prev)
                    : parsed.time_str >= report_start_text;
                if (in_after_start) {
                    sum_after_start += Number(history.cash_increased) || 0;
                }
            });
            opening_balance += (Number(contract.balance) || 0) - sum_after_start;
        });

        let running_balance = opening_balance;
        const table_rows = [];
        let total_net_weight = 0;
        let total_amount = 0;
        let total_prepayment = 0;
        let seq = 1;
        period_histories.forEach((history) => {
            const delta = Number(history.cash_increased) || 0;
            const matched_order = matched_order_by_history.get(history.id);
            const matched_plan = matched_order ? matched_order.plan : null;
            const is_rollback = matched_order ? matched_order.is_rollback : false;
            const parsed_history_time = parse_history_time_with_fallback(history.time);
            const amount = matched_order ? (-delta) : 0;
            const prepayment = matched_order ? 0 : delta;
            const count = matched_plan ? (Number(matched_plan.count) || 0) : 0;
            const net_weight = is_rollback ? -count : count;
            const ticket_no = matched_plan ? (matched_plan.ticket_no || '') : '';

            running_balance += delta;
            total_amount += amount;
            total_prepayment += prepayment;
            total_net_weight += net_weight;

            table_rows.push({
                seq: seq++,
                time: parsed_history_time.valid ? parsed_history_time.moment_time.format('YYYY-MM-DD HH:mm:ss') : parsed_history_time.time_str,
                plan_date: matched_plan ? (matched_plan.plan_time || '').slice(0, 10) : '',
                ticket_no: is_rollback ? `【回退结算】${ticket_no}` : ticket_no,
                stuff_name: matched_plan && matched_plan.stuff ? matched_plan.stuff.name : '',
                main_vehicle: matched_plan && matched_plan.main_vehicle ? matched_plan.main_vehicle.plate : '',
                behind_vehicle: matched_plan && matched_plan.behind_vehicle ? matched_plan.behind_vehicle.plate : '',
                p_weight: matched_plan ? (Number(matched_plan.p_weight) || 0) : 0,
                m_weight: matched_plan ? (Number(matched_plan.m_weight) || 0) : 0,
                net_weight,
                unit_price: matched_plan ? (Number(matched_plan.unit_price) || 0) : 0,
                amount,
                prepayment,
                balance: running_balance,
                comment: matched_order ? '' : (history.comment || ''),
            });
        });

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('客户对账单');
        const title = `${customer.name}${body.start_time} ~ ${body.end_time}对账单`;
        worksheet.addRow([title]);
        worksheet.mergeCells(1, 1, 1, 15);
        worksheet.addRow([
            '序号', '时间', '计划日期', '磅单号', '物料名称', '车牌号', '挂车号',
            '皮重(吨)', '毛重(吨)', '净重(吨)', '单价(元)', '金额(元)', '预收款(元)', '结余(元)', '备注'
        ]);

        table_rows.forEach((row) => {
            worksheet.addRow([
                row.seq, row.time, row.plan_date, row.ticket_no, row.stuff_name, row.main_vehicle, row.behind_vehicle,
                row.p_weight, row.m_weight, row.net_weight, row.unit_price, row.amount, row.prepayment, row.balance, row.comment
            ]);
        });
        worksheet.addRow([
            '', '合计', '', '', '', '', '', '', '',
            total_net_weight, '', total_amount, total_prepayment, running_balance, ''
        ]);

        worksheet.eachRow((row, row_number) => {
            row.eachCell((cell) => {
                cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
                if (row_number <= 2 || row_number === worksheet.rowCount) {
                    cell.font = { bold: true };
                }
            });
        });

        const widths = [8, 20, 12, 14, 14, 12, 12, 10, 10, 10, 10, 12, 12, 12, 30];
        widths.forEach((width, idx) => {
            worksheet.getColumn(idx + 1).width = width;
        });
        [8, 9, 10, 11, 12, 13].forEach((col) => {
            worksheet.getColumn(col).numFmt = '0.00';
        });
        worksheet.getColumn(14).numFmt = '#,##0.00';

        const file_name = '/uploads/customer_statement' + uuid.v4() + '.xlsx';
        await workbook.xlsx.writeFile('/database' + file_name);
        return file_name;
    },
    auto_close_plan: async function () {
        let sq = db_opt.get_sq();
        let stuff = await sq.models.stuff.findAll({ where: { close_time: { [db_opt.Op.ne]: null } } });
        for (let index = 0; index < stuff.length; index++) {
            const element = stuff[index];
            let close_time = element.close_time;
            let delay_days = element.delay_days;
            if (!delay_days) {
                delay_days = 0;
            }
            if (close_time.length > 0) {
                let expired_day = moment().subtract(1 + delay_days, 'days').format('YYYY-MM-DD');
                if (element.close_today) {
                    expired_day = moment().subtract(delay_days, 'days').format('YYYY-MM-DD');
                }
                if (moment().isAfter(moment(close_time, 'HH:mm'))) {
                    let plans = await element.getPlans({
                        where: {
                            [db_opt.Op.and]: [
                                { status: { [db_opt.Op.ne]: 3 } },
                                sq.where(sq.fn('TIMESTAMP', sq.col('plan_time')), {
                                    [db_opt.Op.lte]: sq.fn('TIMESTAMP', expired_day)
                                }),
                            ]
                        }
                    })
                    for (let index = 0; index < plans.length; index++) {
                        try {
                            let plan = await util_lib.get_single_plan_by_id(plans[index].id);
                            await this.plan_close(plan, '过期自动删除', false, true);
                        } catch (error) {
                            console.log(error);
                        }
                    }
                }
            }
        }
    },
    add_vehicle_team: async function (name, token) {
        let user = await rbac_lib.get_user_by_token(token);
        let er = await user.getVehicle_teams({ where: { name: name } });
        if (er.length == 1) {
            throw { err_msg: '已存在' };
        }
        else {
            await user.createVehicle_team({ name: name });
        }
    },
    del_vehicle_team: async function (id, token) {
        let user = await rbac_lib.get_user_by_token(token);
        let er = await user.getVehicle_teams({ where: { id: id } });
        if (er.length == 1) {
            await er[0].destroy();
        }
        else {
            throw { err_msg: '未找到' };
        }
    },
    add_set2team: async function (mv_plate, bv_plate, dr_name, dr_phone, dr_idcard, vt_id, token) {
        let user = await rbac_lib.get_user_by_token(token);
        let vts = await user.getVehicle_teams({ where: { id: vt_id } });
        if (vts.length != 1) {
            throw { err_msg: '未找到车队' };
        }
        let vt = vts[0]
        let mv = await this.fetch_vehicle(mv_plate)
        let bv = await this.fetch_vehicle(bv_plate, true)
        let dr = await this.fetch_driver(dr_name, dr_phone, dr_idcard);
        let er = await vt.getVehicle_sets({ where: { mainVehicleId: mv.id } });
        if (er.length > 0) {
            throw { err_msg: '主车已存在' };
        }
        await vt.createVehicle_set({
            mainVehicleId: mv.id,
            behindVehicleId: bv.id,
            driverId: dr.id
        });
    },
    del_set_from_team: async function (set_id, vt_id, token) {
        let user = await rbac_lib.get_user_by_token(token);
        let vts = await user.getVehicle_teams({ where: { id: vt_id } });
        if (vts.length != 1) {
            throw { err_msg: '未找到车队' };
        }
        let vt = vts[0]
        let sets = await vt.getVehicle_sets({ where: { id: set_id } });
        if (sets.length != 1) {
            throw { err_msg: '未找到车辆' };
        }
        await sets[0].destroy();
    },
    get_all_vehicle_team: async function (token, pageNo) {
        let user = await rbac_lib.get_user_by_token(token);
        let resp = await user.getVehicle_teams({
            offset: pageNo * 20, limit: 20,
            include: [{
                model: db_opt.get_sq().models.vehicle_set,
                include: [
                    { model: db_opt.get_sq().models.vehicle, as: 'main_vehicle', paranoid: false },
                    { model: db_opt.get_sq().models.vehicle, as: 'behind_vehicle', paranoid: false },
                    { model: db_opt.get_sq().models.driver, paranoid: false }
                ]
            }]
        });
        let total = await user.countVehicle_teams();

        return {
            rows: resp,
            count: total
        }
    },
    stuff_price_timeout: async function () {
        let sq = db_opt.get_sq();
        let stuff = await sq.models.stuff.findAll({
            where: {
                change_last_minutes: {
                    [db_opt.Op.ne]: 0,
                }
            }
        });
        for (let index = 0; index < stuff.length; index++) {
            const element = stuff[index];
            element.change_last_minutes--;
            if (element.change_last_minutes <= 0) {
                let company = await element.getCompany();
                await this.pri_change_stuff_price(element, element.next_price, '定时调价:' + element.next_comment, element.next_operator, company.price_impact_plan);
                element.next_price = 0;
                element.next_comment = '';
                element.next_operator = '';
                element.change_last_minutes = 0;
            }
            await element.save();
        }
    },
    set_fapiao_delivered: async function (plan_id, token, delivered) {
        await this.action_in_plan(plan_id, token, -1, async (plan, t) => {
            if (plan.status == 0) {
                throw { err_msg: '计划需要先未确认' };
            }
            plan.fapiao_delivered = delivered;
            await plan.save({ transaction: t });
            await this.record_plan_history(plan, (await rbac_lib.get_user_by_token(token)).name, delivered ? '发票已交付' : '发票未交付', t);
        });
    },
    is_in_blacklist: async function (companyId, driverId, mainVehicleId, behindVehicleId) {
        let blacklist = await db_opt.get_sq().models.blacklist.findOne({
            where: {
                companyId: companyId,
                [db_opt.Op.or]: [
                    { driverId: { [db_opt.Op.eq]: driverId } },
                    { vehicleId: { [db_opt.Op.eq]: mainVehicleId } },
                    { vehicleId: { [db_opt.Op.eq]: behindVehicleId } }
                ]
            }
        });
        return blacklist != null;
    },
    prepare_sct_value: async function (plan) {
        let sq = db_opt.get_sq();
        let all_ssi = await plan.stuff.getSct_scale_items({ order: [['id', 'ASC']] });
        for (let index = 0; index < all_ssi.length; index++) {
            const element = all_ssi[index];
            let sct_info = await plan.getPlan_sct_infos({ where: { sctScaleItemId: element.id } });
            if (sct_info.length == 0) {
                let new_psi = await sq.models.plan_sct_info.create({ value: '' });
                await new_psi.setPlan(plan);
                await new_psi.setSct_scale_item(element);
            }
        }
    },
    walk_through2checkout: async function () {
        let sq = db_opt.get_sq();
        let now_time = moment().format('HH:mm:ss');
        let now_date = moment().format('YYYY-MM-DD');
        let stuff = await sq.models.stuff.findAll({
            where: {
                delay_checkout_time: {
                    [db_opt.Op.lt]: now_time
                },
                last_delay_checkout: {
                    [db_opt.Op.or]: [
                        { [db_opt.Op.eq]: null },
                        { [db_opt.Op.ne]: now_date }
                    ],
                },
                checkout_delay: true,
            }
        });

        for (let index = 0; index < stuff.length; index++) {
            const element = stuff[index];
            try {
                await sq.transaction({ savepoint: true }, async (t) => {
                    let company = await element.getCompany();
                    let admin_user = await company.getRbac_users({
                        where: {
                            fixed: true,
                        }
                    });
                    if (admin_user.length > 0) {
                        admin_user = admin_user[0];
                    }
                    else {
                        throw { err_msg: '未找到管理员' };
                    }
                    let plans = await element.getPlans({
                        where: {
                            status: 2,
                            is_buy: false,
                            count: {
                                [db_opt.Op.gt]: 0
                            },
                            checkout_delay: true,
                        }
                    });
                    for (let index = 0; index < plans.length; index++) {
                        const plan = plans[index];
                        await this.checkout_plan(plan.id, admin_user.online_token);
                    }
                    element.last_delay_checkout = now_date;
                    await element.save();
                });
            } catch (error) {
                console.log(error);
            }
        }
    },
    set_extrac_info_content: async function (plan_id, title_id, content) {
        let plan = await util_lib.get_single_plan_by_id(plan_id);
        let ei_configs = await plan.stuff.company.getExtra_info_configs({
            where: {
                id: title_id
            }
        });
        if (ei_configs.length != 1) {
            throw { err_msg: '无额外信息项' };
        }
        let exist_contents = await plan.getExtra_info_contents({
            where: {
                extraInfoConfigId: title_id
            }
        });
        if (exist_contents.length != 1) {
            await ei_configs[0].createExtra_info_content({
                content: content,
                planId: plan_id
            })
        }
        else {
            exist_contents[0].content = content;
            await exist_contents[0].save();
        }
    },
    get_extra_info_config_ids: async function (plan_id) {
        let plan = await util_lib.get_single_plan_by_id(plan_id);
        let ei_configs = await plan.stuff.company.getExtra_info_configs({
            order: [['id', 'DESC']]
        });
        let ids = [];
        for (let index = 0; index < ei_configs.length; index++) {
            const element = ei_configs[index];
            ids.push(element.id);
        }
        return ids;
    }
};