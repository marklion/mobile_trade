const db_opt = require('../db_opt');
const moment = require('moment');

module.exports = {
    get_stuff: async function (company, pageNo) {
        let rows = await company.getTrade_stuffs({ offset: pageNo * 20, limit: 20 });
        let count = await company.countTrade_stuffs();
        return { rows, count };
    },
    add_stuff: async function (name, company, expect_load = 0) {
        let exist_records = await company.getTrade_stuffs({ where: { name } });
        if (exist_records.length > 0) {
            throw {
                err_msg: '物料已存在'
            }
        }
        return await company.createTrade_stuff({ name, expect_load });
    },
    delete_stuff: async function (id) {
        let sq = db_opt.get_sq();
        let exist_record = await sq.models.trade_stuff.findByPk(id);
        if (!exist_record) {
            throw {
                err_msg: '物料不存在'
            }
        }
        if (await exist_record.countTrade_contracts({ paranoid: false }) > 0) {
            throw { err_msg: '物料已关联合同，不能删除' };
        }
        await exist_record.destroy();
    },
    update_stuff: async function (id, name, expect_load) {
        let sq = db_opt.get_sq();
        let exist_record = await sq.models.trade_stuff.findByPk(id);
        if (!exist_record) {
            throw {
                err_msg: '物料不存在'
            }
        }
        let exist_name = await sq.models.trade_stuff.findOne({ where: { name } });
        if (exist_name && exist_name.id !== id) {
            throw {
                err_msg: '物料名称已存在'
            }
        }
        exist_record.name = name;
        if (expect_load !== undefined) {
            exist_record.expect_load = expect_load;
        }
        await exist_record.save();
    },
    add_contract: async function (trade_contract_req, stuff, company) {
        let exist_records = await stuff.getTrade_contracts({ where: { companyId: company.id } });
        if (exist_records.length != 0) {
            throw {
                err_msg: '合同已存在'
            }
        }
        return await stuff.createTrade_contract({
            companyId: company.id,
            is_buy: trade_contract_req.is_buy,
            begin_date: trade_contract_req.begin_date,
            end_date: trade_contract_req.end_date,
            is_enabled: trade_contract_req.is_enable
        });
    },
    del_contract: async function (id) {
        let sq = db_opt.get_sq();
        let exist_record = await sq.models.trade_contract.findByPk(id);
        if (!exist_record) {
            throw {
                err_msg: '合同不存在'
            }
        }
        if (exist_record.balance !== 0
            || await exist_record.countTrade_orders({ paranoid: false }) > 0
            || await exist_record.countTrade_cash_nodes({ paranoid: false }) > 0) {
            throw { err_msg: '合同已有订单、资金记录或余额，不能删除' };
        }
        await exist_record.destroy();
    },
    update_contract: async function (id, trade_contract_req) {
        let sq = db_opt.get_sq();
        let exist_record = await sq.models.trade_contract.findByPk(id);
        if (!exist_record) {
            throw {
                err_msg: '合同不存在'
            }
        }
        let duplicate_record = await sq.models.trade_contract.findOne({
            where: {
                tradeStuffId: trade_contract_req.stuff_id,
                companyId: trade_contract_req.company_id,
            }
        });
        if (duplicate_record && duplicate_record.id !== id) {
            throw {
                err_msg: '合同已存在'
            }
        }
        const identity_changed = exist_record.tradeStuffId !== trade_contract_req.stuff_id
            || exist_record.companyId !== trade_contract_req.company_id
            || exist_record.is_buy !== trade_contract_req.is_buy;
        if (identity_changed && (exist_record.balance !== 0
            || await exist_record.countTrade_orders({ paranoid: false }) > 0
            || await exist_record.countTrade_cash_nodes({ paranoid: false }) > 0)) {
            throw { err_msg: '合同已有订单、资金记录或余额，不能修改物料、交易公司或合同类型' };
        }
        exist_record.tradeStuffId = trade_contract_req.stuff_id;
        exist_record.companyId = trade_contract_req.company_id;
        exist_record.is_buy = trade_contract_req.is_buy;
        exist_record.begin_date = trade_contract_req.begin_date;
        exist_record.end_date = trade_contract_req.end_date;
        exist_record.is_enabled = trade_contract_req.is_enable;
        await exist_record.save();
    },
    search_contract: async function (search_object, all_stuffs) {
        let sq = db_opt.get_sq();
        let where = {};
        let stuff_ids = all_stuffs.map(stuff => stuff.id);
        if (search_object.is_buy !== undefined) {
            where.is_buy = search_object.is_buy;
        }
        if (search_object.stuffId !== undefined) {
            where.tradeStuffId = stuff_ids.includes(search_object.stuffId) ? search_object.stuffId : [];
        }
        else {
            where.tradeStuffId = stuff_ids;
        }
        if (search_object.companyId !== undefined) {
            where.companyId = search_object.companyId;
        }
        let contract_records = await sq.models.trade_contract.findAll({
            where: where,
            order: [['id', 'DESC']],
            limit: 20,
            offset: search_object.pageNo * 20,
            include: [
                { model: sq.models.trade_stuff },
                { model: sq.models.company }
            ],
        });
        let contracts = contract_records.map(record => {
            let contract = record.toJSON();
            contract.stuff = contract.trade_stuff;
            contract.is_enable = contract.is_enabled;
            delete contract.trade_stuff;
            delete contract.is_enabled;
            return contract;
        });
        return {
            contracts: contracts,
            total: await sq.models.trade_contract.count({ where: where })
        };
    },
    get_trade_contract: async function (contract_id, company, options = {}) {
        let sq = db_opt.get_sq();
        let include = [{ model: sq.models.company }];
        if (company) {
            include.push({
                model: sq.models.trade_stuff,
                required: true,
                where: { companyId: company.id },
            });
        }
        else {
            include.push({ model: sq.models.trade_stuff });
        }
        return await sq.models.trade_contract.findOne({
            where: { id: contract_id },
            include: include,
            ...options,
        });
    },
    get_settlement_contracts: async function (company, company_id, is_buy, options = {}) {
        let sq = db_opt.get_sq();
        let where = {};
        if (company_id !== undefined) {
            where.companyId = company_id;
        }
        if (is_buy !== undefined) {
            where.is_buy = is_buy;
        }
        return await sq.models.trade_contract.findAll({
            where: where,
            include: [
                { model: sq.models.company },
                {
                    model: sq.models.trade_stuff,
                    required: true,
                    where: { companyId: company.id },
                },
            ],
            order: [['id', 'ASC']],
            ...options,
        });
    },
    unsettled_order_where: function (contract_ids) {
        return {
            tradeContractId: { [db_opt.Op.in]: contract_ids },
            is_settled: false,
            running: false,
            load_date: { [db_opt.Op.ne]: null },
            count: { [db_opt.Op.ne]: 0 },
        };
    },
    expected_order_where: function (contract_ids) {
        return {
            tradeContractId: { [db_opt.Op.in]: contract_ids },
            is_settled: false,
            [db_opt.Op.or]: [
                { running: true },
                { load_date: { [db_opt.Op.ne]: null } },
            ],
        };
    },
    round_money: function (value) {
        return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
    },
    get_trade_order_group: async function (group_id, company, options = {}) {
        let sq = db_opt.get_sq();
        return await sq.models.trade_order_group.findOne({
            where: { id: group_id, companyId: company.id },
            ...options,
        });
    },
    trade_order_group_create: async function (name, company) {
        let trimmed_name = typeof name === 'string' ? name.trim() : '';
        if (!trimmed_name) {
            throw { err_msg: '请填写采销组合名称' };
        }
        if (trimmed_name.length > 100) {
            throw { err_msg: '采销组合名称不能超过100个字符' };
        }
        return await company.createTrade_order_group({ name: trimmed_name });
    },
    trade_order_group_delete: async function (group_id, company) {
        let group = await this.get_trade_order_group(group_id, company);
        if (!group) {
            throw { err_msg: '采销组合不存在或无权限操作' };
        }
        await group.destroy();
    },
    calculate_trade_order_group: function (orders) {
        let completed_orders = orders.filter(order => !order.running && order.load_date);
        let all_settled = completed_orders.length > 0 && orders.every(order => {
            return !order.running && (!order.load_date || order.is_settled);
        });
        let profit = 0;
        if (all_settled) {
            profit = this.round_money(completed_orders.reduce((sum, order) => {
                let amount = this.round_money(order.count * order.unit_price);
                return sum + (order.trade_contract.is_buy ? -amount : amount);
            }, 0));
        }
        return {
            order_count: orders.length,
            running_order_count: orders.filter(order => order.running).length,
            unsettled_order_count: completed_orders.filter(order => !order.is_settled).length,
            all_settled: all_settled,
            profit: profit,
        };
    },
    trade_order_group_search: async function (search_object, company) {
        let sq = db_opt.get_sq();
        let where = { companyId: company.id };
        if (search_object.name) {
            where.name = { [db_opt.Op.like]: `%${search_object.name}%` };
        }
        let groups = await sq.models.trade_order_group.findAll({
            where: where,
            order: [['id', 'DESC']],
            limit: 20,
            offset: search_object.pageNo * 20,
        });
        let group_ids = groups.map(group => group.id);
        let orders = [];
        if (group_ids.length > 0) {
            orders = await sq.models.trade_order.findAll({
                where: { tradeOrderGroupId: { [db_opt.Op.in]: group_ids } },
                include: [{ model: sq.models.trade_contract, attributes: ['is_buy'] }],
            });
        }
        return {
            groups: groups.map(group => {
                let ret = group.toJSON();
                ret.createdAt = moment(ret.createdAt).format('YYYY-MM-DD HH:mm:ss');
                let group_orders = orders.filter(order => order.tradeOrderGroupId === group.id);
                return Object.assign(ret, this.calculate_trade_order_group(group_orders));
            }),
            total: await sq.models.trade_order_group.count({ where: where }),
        };
    },
    refresh_trade_order_group_profit: async function (group_id, options = {}) {
        let sq = db_opt.get_sq();
        let group = await sq.models.trade_order_group.findByPk(group_id, options);
        if (!group) {
            return;
        }
        let orders = await sq.models.trade_order.findAll({
            where: { tradeOrderGroupId: group_id },
            include: [{ model: sq.models.trade_contract, attributes: ['is_buy'] }],
            transaction: options.transaction,
            lock: options.lock,
        });
        let calculation = this.calculate_trade_order_group(orders);
        if (group.profit !== calculation.profit) {
            group.profit = calculation.profit;
            await group.save({ transaction: options.transaction });
        }
    },
    trade_order_include: function (company) {
        let sq = db_opt.get_sq();
        let contract_include = [{ model: sq.models.company }];
        if (company) {
            contract_include.push({
                model: sq.models.trade_stuff,
                required: true,
                where: { companyId: company.id },
            });
        }
        else {
            contract_include.push({ model: sq.models.trade_stuff });
        }
        return [
            {
                model: sq.models.trade_contract,
                required: true,
                include: contract_include,
            },
            { model: sq.models.vehicle, as: 'main_vehicle', paranoid: false },
            { model: sq.models.vehicle, as: 'behind_vehicle', paranoid: false },
            { model: sq.models.driver, paranoid: false },
            { model: sq.models.trade_order_group, paranoid: false },
        ];
    },
    format_trade_order: function (record) {
        let order = record.toJSON();
        order.contract = order.trade_contract;
        order.contract.stuff = order.contract.trade_stuff;
        order.contract.is_enable = order.contract.is_enabled;
        delete order.contract.trade_stuff;
        delete order.contract.is_enabled;
        delete order.trade_contract;
        order.group = order.trade_order_group || null;
        delete order.trade_order_group;
        order.plan_id = order.planId || null;
        return order;
    },
    get_trade_order: async function (trade_order_id, company, options = {}) {
        let sq = db_opt.get_sq();
        return await sq.models.trade_order.findOne({
            where: { id: trade_order_id },
            include: this.trade_order_include(company),
            ...options,
        });
    },
    settlement_search: async function (search_object, company) {
        let sq = db_opt.get_sq();
        let contracts = await this.get_settlement_contracts(company, search_object.company_id, search_object.is_buy);
        let contract_map = new Map();
        let group_map = new Map();
        contracts.forEach(contract => {
            let key = `${contract.companyId}-${contract.is_buy}`;
            if (!group_map.has(key)) {
                group_map.set(key, {
                    company: {
                        id: contract.company.id,
                        name: contract.company.name,
                    },
                    is_buy: contract.is_buy,
                    order_count: 0,
                    order_amount: 0,
                    expected_amount: 0,
                    balance: 0,
                    contracts: [],
                });
            }
            let group = group_map.get(key);
            group.contracts.push({
                id: contract.id,
                balance: contract.balance,
                stuff: {
                    id: contract.trade_stuff.id,
                    name: contract.trade_stuff.name,
                },
            });
            group.balance = this.round_money(group.balance + contract.balance);
            contract_map.set(contract.id, contract);
        });
        let contract_ids = Array.from(contract_map.keys());
        if (contract_ids.length > 0) {
            let orders = await sq.models.trade_order.findAll({
                where: this.expected_order_where(contract_ids),
            });
            orders.forEach(order => {
                let contract = contract_map.get(order.tradeContractId);
                let group = group_map.get(`${contract.companyId}-${contract.is_buy}`);
                group.expected_amount = this.round_money(group.expected_amount + this.round_money(order.unit_price * contract.trade_stuff.expect_load));
                if (!order.running && order.load_date && order.count !== 0) {
                    group.order_count += 1;
                    group.order_amount = this.round_money(group.order_amount + this.round_money(order.count * order.unit_price));
                }
            });
        }
        let settlements = Array.from(group_map.values()).sort((a, b) => {
            let company_compare = a.company.name.localeCompare(b.company.name, 'zh-Hans-CN');
            return company_compare || Number(b.is_buy) - Number(a.is_buy);
        });
        return {
            settlements: settlements.slice(search_object.pageNo * 20, search_object.pageNo * 20 + 20),
            total: settlements.length,
        };
    },
    settlement_orders: async function (search_object, company) {
        let sq = db_opt.get_sq();
        let contracts = await this.get_settlement_contracts(company, search_object.company_id, search_object.is_buy);
        let contract_ids = contracts.map(contract => contract.id);
        if (contract_ids.length === 0) {
            return { orders: [], total: 0 };
        }
        let where = this.unsettled_order_where(contract_ids);
        let orders = await sq.models.trade_order.findAll({
            where: where,
            include: this.trade_order_include(company),
            order: [['id', 'DESC']],
            limit: 20,
            offset: search_object.pageNo * 20,
        });
        return {
            orders: orders.map(this.format_trade_order),
            total: await sq.models.trade_order.count({ where: where }),
        };
    },
    change_contract_balance: async function (contract, amount, operator, reason, transaction) {
        let balance_before = this.round_money(contract.balance);
        let balance_after = this.round_money(balance_before + amount);
        contract.balance = balance_after;
        await contract.save({ transaction: transaction });
        return await contract.createTrade_cash_node({
            amount: this.round_money(amount),
            balance_before: balance_before,
            balance_after: balance_after,
            reason: reason,
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统',
        }, { transaction: transaction });
    },
    settle_orders: async function (company_id, is_buy, operator, company) {
        let sq = db_opt.get_sq();
        return await sq.transaction(async t => {
            let contracts = await this.get_settlement_contracts(company, company_id, is_buy, {
                transaction: t,
                lock: t.LOCK.UPDATE,
            });
            if (contracts.length === 0) {
                throw { err_msg: '合同不存在或无权限操作' };
            }
            let contract_ids = contracts.map(contract => contract.id);
            let orders = await sq.models.trade_order.findAll({
                where: this.unsettled_order_where(contract_ids),
                transaction: t,
                lock: t.LOCK.UPDATE,
            });
            if (orders.length === 0) {
                throw { err_msg: '没有待结算订单' };
            }
            let total_amount = 0;
            let timestamp = moment().format('YYYY-MM-DD HH:mm:ss');
            for (let contract of contracts) {
                let contract_orders = orders.filter(order => order.tradeContractId === contract.id);
                if (contract_orders.length === 0) {
                    continue;
                }
                let contract_amount = this.round_money(contract_orders.reduce((sum, order) => {
                    return sum + this.round_money(order.count * order.unit_price);
                }, 0));
                let delta = contract.is_buy ? -contract_amount : contract_amount;
                await this.change_contract_balance(
                    contract,
                    delta,
                    operator,
                    `订单结算，共${contract_orders.length}笔，金额${contract_amount.toFixed(2)}元`,
                    t
                );
                for (let order of contract_orders) {
                    order.is_settled = true;
                    await order.save({ transaction: t });
                    await order.createTrade_history_node({
                        action: '订单结算',
                        timestamp: timestamp,
                        operator: operator || '系统',
                    }, { transaction: t });
                }
                total_amount = this.round_money(total_amount + contract_amount);
            }
            let group_ids = new Set(orders.map(order => order.tradeOrderGroupId).filter(id => id));
            for (let group_id of group_ids) {
                await this.refresh_trade_order_group_profit(group_id, {
                    transaction: t,
                    lock: t.LOCK.UPDATE,
                });
            }
            return {
                result: true,
                order_count: orders.length,
                amount: total_amount,
                balance: this.round_money(contracts.reduce((sum, contract) => sum + contract.balance, 0)),
            };
        });
    },
    charge_balance: async function (contract_id, amount, reason, operator, company) {
        if (!Number.isFinite(amount) || amount <= 0) {
            throw { err_msg: '金额必须大于0' };
        }
        let trimmed_reason = typeof reason === 'string' ? reason.trim() : '';
        if (!trimmed_reason) {
            throw { err_msg: '请填写理由' };
        }
        let sq = db_opt.get_sq();
        return await sq.transaction(async t => {
            let contract = await this.get_trade_contract(contract_id, company, {
                transaction: t,
                lock: t.LOCK.UPDATE,
            });
            if (!contract) {
                throw { err_msg: '合同不存在或无权限操作' };
            }
            let delta = contract.is_buy ? amount : -amount;
            await this.change_contract_balance(
                contract,
                delta,
                operator,
                `${contract.is_buy ? '预付' : '预收'}：${trimmed_reason}`,
                t
            );
            return {
                result: true,
                balance: contract.balance,
            };
        });
    },
    balance_history: async function (search_object, company) {
        let sq = db_opt.get_sq();
        let contracts = await this.get_settlement_contracts(company, search_object.company_id, search_object.is_buy);
        let contract_ids = contracts.map(contract => contract.id);
        if (contract_ids.length === 0) {
            return { histories: [], total: 0 };
        }
        let resp = await sq.models.trade_cash_node.findAndCountAll({
            where: { tradeContractId: { [db_opt.Op.in]: contract_ids } },
            order: [['id', 'DESC']],
            limit: 20,
            offset: search_object.pageNo * 20,
        });
        let contract_map = new Map(contracts.map(contract => [contract.id, contract]));
        let histories = resp.rows.map(record => {
            let history = record.toJSON();
            let contract = contract_map.get(history.tradeContractId);
            history.contract = {
                id: contract.id,
                balance: contract.balance,
                stuff: {
                    id: contract.trade_stuff.id,
                    name: contract.trade_stuff.name,
                },
            };
            return history;
        });
        return { histories: histories, total: resp.count };
    },
    trade_order_link_contracts: async function (trade_contract_id, company) {
        const trade_contract = await this.get_trade_contract(trade_contract_id, company);
        if (!trade_contract) {
            throw { err_msg: '贸易合同不存在或无权限操作' };
        }
        const sq = db_opt.get_sq();
        const contracts = await sq.models.contract.findAll({
            where: {
                buyCompanyId: company.id,
                saleCompanyId: trade_contract.companyId,
            },
            include: [{ model: sq.models.stuff }],
            order: [['id', 'DESC']],
        });
        return { contracts };
    },
    create_linked_plan: async function (order, link_req, company, user, transaction) {
        const sq = db_opt.get_sq();
        const contract = await sq.models.contract.findOne({
            where: {
                id: link_req.link_contract_id,
                buyCompanyId: company.id,
                saleCompanyId: order.trade_contract.companyId,
            },
            include: [{ model: sq.models.stuff }],
            transaction,
        });
        if (!contract) {
            throw { err_msg: '采购合同不存在或不属于当前交易双方' };
        }
        const stuff = contract.stuff.find(item => item.id === link_req.link_stuff_id);
        if (!stuff) {
            throw { err_msg: '所选物料不在采购合同中' };
        }
        if (!await contract.hasRbac_user(user, { transaction })) {
            await contract.addRbac_user(user, { transaction });
        }
        if (!link_req.link_plan_time) {
            throw { err_msg: '请选择计划日期' };
        }
        const plan_lib = require('./plan_lib');
        const plan = await plan_lib.create_buy_plan({
            plan_time: link_req.link_plan_time,
            comment: link_req.comment,
            use_for: link_req.use_for,
            drop_address: link_req.drop_address,
            stuff_id: stuff.id,
            main_vehicle_id: order.mainVehicleId,
            behind_vehicle_id: order.behindVehicleId,
            driver_id: order.driverId,
        }, company, user, { transaction });
        order.planId = plan.id;
        await order.save({ transaction });
        return plan;
    },
    trade_order_create: async function (trade_order_req, operator, company) {
        const sq = db_opt.get_sq();
        if (trade_order_req.unit_price < 0) {
            throw { err_msg: '单价不能小于0' };
        }
        const contract = await this.get_trade_contract(trade_order_req.contract_id, company);
        const group = await this.get_trade_order_group(trade_order_req.group_id, company);
        const mv = await sq.models.vehicle.findByPk(trade_order_req.main_vehicle_id);
        const bv = await sq.models.vehicle.findByPk(trade_order_req.behind_vehicle_id);
        const driver = await sq.models.driver.findByPk(trade_order_req.driver_id);
        if (!contract) {
            throw { err_msg: '合同不存在或无权限操作' };
        }
        if (!contract.is_enabled) {
            throw { err_msg: '合同未启用' };
        }
        if (!group) {
            throw { err_msg: '采销组合不存在或无权限操作' };
        }
        if (!mv || !bv || !driver) {
            throw { err_msg: '车辆或司机不存在' };
        }
        const order = await sq.models.trade_order.create({
            tradeContractId: trade_order_req.contract_id,
            tradeOrderGroupId: trade_order_req.group_id,
            mainVehicleId: trade_order_req.main_vehicle_id,
            behindVehicleId: trade_order_req.behind_vehicle_id,
            driverId: trade_order_req.driver_id,
            unit_price: trade_order_req.unit_price,
            running: true,
        });
        await order.createTrade_history_node({
            action: '创建订单',
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统'
        });
        if (group.profit !== 0) {
            group.profit = 0;
            await group.save();
        }
        return this.format_trade_order(await this.get_trade_order(order.id, company));
    },
    trade_order_link: async function (trade_order_id, link_req, operator, company, user) {
        const sq = db_opt.get_sq();
        let linked_plan;
        await sq.transaction(async t => {
            const order = await this.get_trade_order(trade_order_id, company, {
                transaction: t,
                lock: t.LOCK.UPDATE,
            });
            if (!order) {
                throw { err_msg: '订单不存在或无权限操作' };
            }
            if (!order.running) {
                throw { err_msg: '已结束订单不能关联采购计划' };
            }
            if (order.planId) {
                throw { err_msg: '订单已关联采购计划' };
            }
            linked_plan = await this.create_linked_plan(order, link_req, company, user, t);
            await order.createTrade_history_node({
                action: `关联采购计划#${linked_plan.id}`,
                timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
                operator: operator || '系统'
            }, { transaction: t });
            await this.sync_linked_trade_order_price(linked_plan, operator, t);
        });
        const plan_lib = require('./plan_lib');
        await plan_lib.after_buy_plan_created(linked_plan, user.online_token);
        return this.format_trade_order(await this.get_trade_order(trade_order_id, company));
    },
    trade_order_plan: async function (trade_order_id, company) {
        const order = await this.get_trade_order(trade_order_id, company);
        if (!order || !order.planId) {
            throw { err_msg: '关联计划不存在或无权限查看' };
        }
        const util_lib = require('./util_lib');
        return { plan: await util_lib.get_single_plan_by_id(order.planId) };
    },
    finish_linked_trade_order: async function (plan, transaction = undefined) {
        if (!plan || !plan.id || !plan.companyId) {
            return;
        }
        const sq = db_opt.get_sq();
        const order = await sq.models.trade_order.findOne({
            where: { planId: plan.id },
            include: this.trade_order_include(),
            transaction,
            lock: transaction ? transaction.LOCK.UPDATE : undefined,
        });
        if (!order || !order.running || order.is_settled || order.trade_contract.trade_stuff.companyId !== plan.companyId) {
            return;
        }
        const rollback_nodes = await order.getTrade_history_nodes({
            where: { action: { [db_opt.Op.like]: '关联采购计划回退%' } },
            limit: 1,
            transaction,
        });
        const ticket_lib = require('./ticket_lib');
        const ticket = await ticket_lib.get_ticket(plan.id, plan);
        const attachment = await ticket_lib.render_ticket_png(ticket);
        order.running = false;
        order.count = plan.count;
        order.unit_price = plan.unit_price;
        order.load_date = moment().format('YYYY-MM-DD HH:mm:ss');
        await order.save({ transaction });
        await order.createTrade_history_node({
            action: rollback_nodes.length > 0 ? '重新出厂完成订单' : '完成订单',
            timestamp: order.load_date,
            operator: '系统',
            attachment,
            lat: plan.stuff.company.pos_lat,
            lon: plan.stuff.company.pos_lon,
        }, { transaction });
    },
    unlink_linked_trade_order: async function (plan, operator, transaction = undefined) {
        if (!plan || !plan.id) {
            return;
        }
        const sq = db_opt.get_sq();
        const order = await sq.models.trade_order.findOne({
            where: { planId: plan.id },
            transaction,
            lock: transaction ? transaction.LOCK.UPDATE : undefined,
        });
        if (!order) {
            return;
        }
        await order.createTrade_history_node({
            action: `关联采购计划#${plan.id}非正常关闭，已解除关联`,
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统',
        }, { transaction });
        order.planId = null;
        await order.save({ transaction });
    },
    sync_linked_trade_order_price: async function (plan, operator, transaction = undefined) {
        if (!plan || !plan.id) {
            return;
        }
        const sq = db_opt.get_sq();
        const order = await sq.models.trade_order.findOne({
            where: { planId: plan.id },
            transaction,
            lock: transaction ? transaction.LOCK.UPDATE : undefined,
        });
        if (!order || order.is_settled) {
            return;
        }
        const old_price = Number(order.unit_price);
        const new_price = Number(plan.unit_price);
        if (!Number.isFinite(new_price) || old_price === new_price) {
            return;
        }
        order.unit_price = new_price;
        await order.save({ transaction });
        await order.createTrade_history_node({
            action: `订单调价：单价由${old_price.toFixed(2)}元调整为${new_price.toFixed(2)}元，原因：关联采购计划#${plan.id}调价`,
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统',
        }, { transaction });
    },
    rollback_linked_trade_order: async function (plan, rollback_content, operator, transaction = undefined) {
        if (!plan || !plan.id) {
            return;
        }
        const sq = db_opt.get_sq();
        const order = await sq.models.trade_order.findOne({
            where: { planId: plan.id },
            transaction,
            lock: transaction ? transaction.LOCK.UPDATE : undefined,
        });
        if (!order || order.is_settled) {
            return;
        }
        order.running = true;
        order.count = 0;
        order.load_date = null;
        await order.save({ transaction });
        await order.createTrade_history_node({
            action: `关联采购计划回退出厂：${rollback_content}，贸易订单恢复进行中`,
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统',
        }, { transaction });
    },
    trade_order_change_price: async function (trade_order_id, unit_price, comment, operator, company) {
        if (!Number.isFinite(unit_price) || unit_price < 0) {
            throw { err_msg: '单价不能小于0' };
        }
        let trimmed_comment = typeof comment === 'string' ? comment.trim() : '';
        if (!trimmed_comment) {
            throw { err_msg: '请填写调价原因' };
        }
        let sq = db_opt.get_sq();
        await sq.transaction(async t => {
            let order = await this.get_trade_order(trade_order_id, company, {
                transaction: t,
                lock: t.LOCK.UPDATE,
            });
            if (!order) {
                throw { err_msg: '订单不存在或无权限操作' };
            }
            if (order.is_settled) {
                throw { err_msg: '已结算订单不允许调价' };
            }
            if (order.planId) {
                throw { err_msg: '关联订单价格由采购计划同步，不能单独调价' };
            }
            let old_price = Number(order.unit_price);
            order.unit_price = unit_price;
            await order.save({ transaction: t });
            let action = `订单调价：单价由${old_price.toFixed(2)}元调整为${Number(unit_price).toFixed(2)}元`;
            if (trimmed_comment) {
                action += `，原因：${trimmed_comment}`;
            }
            await order.createTrade_history_node({
                action: action,
                timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
                operator: operator || '系统',
            }, { transaction: t });
        });
    },
    trade_order_cancel: async function (trade_order_id, operator, company) {
        let order = await this.get_trade_order(trade_order_id, company);
        if (!order) {
            throw { err_msg: '订单不存在或无权限操作' };
        }
        if (!order.running) {
            throw { err_msg: '订单已结束' };
        }
        if (order.planId) {
            const util_lib = require('./util_lib');
            const plan_lib = require('./plan_lib');
            const plan = await util_lib.get_single_plan_by_id(order.planId);
            if (!plan) {
                throw { err_msg: '关联采购计划不存在，取消贸易订单失败' };
            }
            await plan_lib.plan_close(plan, operator || '系统', true);
        }
        order.running = false;
        order.count = 0;
        await order.save();
        await order.createTrade_history_node({
            action: '取消订单',
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统'
        });
        if (order.tradeOrderGroupId) {
            await this.refresh_trade_order_group_profit(order.tradeOrderGroupId);
        }
        return order;
    },
    trade_order_finish: async function (trade_order_id, count, operator, company, finish_info) {
        if (count <= 0) {
            throw { err_msg: '装载量必须大于0' };
        }
        if (!finish_info || typeof finish_info.attachment !== 'string' || !finish_info.attachment.trim()) {
            throw { err_msg: '请上传图片附件' };
        }
        if (typeof finish_info.lat !== 'number' || !Number.isFinite(finish_info.lat) || finish_info.lat < -90 || finish_info.lat > 90) {
            throw { err_msg: '纬度必须是-90到90之间的数字' };
        }
        if (typeof finish_info.lon !== 'number' || !Number.isFinite(finish_info.lon) || finish_info.lon < -180 || finish_info.lon > 180) {
            throw { err_msg: '经度必须是-180到180之间的数字' };
        }
        let order = await this.get_trade_order(trade_order_id, company);
        if (!order) {
            throw { err_msg: '订单不存在或无权限操作' };
        }
        if (!order.running) {
            throw { err_msg: '订单已结束' };
        }
        if (order.planId) {
            throw { err_msg: '关联订单需在采购计划出厂后自动完成' };
        }
        order.running = false;
        order.count = count;
        order.load_date = moment().format('YYYY-MM-DD HH:mm:ss');
        await order.save();
        await order.createTrade_history_node({
            action: '完成订单',
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统',
            attachment: finish_info.attachment.trim(),
            lat: finish_info.lat,
            lon: finish_info.lon,
        });
        return order;
    },
    trade_order_history: async function (trade_order_id, company) {
        let order = await this.get_trade_order(trade_order_id, company);
        if (!order) {
            throw { err_msg: '订单不存在或无权限操作' };
        }
        let history_nodes = await order.getTrade_history_nodes({ order: [['id', 'ASC']] });
        return { history_nodes };
    },
    trade_order_search: async function (search_object, company) {
        let sq = db_opt.get_sq();
        let where = {};
        if (search_object.contract_id !== undefined) {
            where.tradeContractId = search_object.contract_id;
        }
        if (search_object.group_id !== undefined) {
            where.tradeOrderGroupId = search_object.group_id;
        }
        if (search_object.running !== undefined) {
            where.running = search_object.running;
        }
        if (search_object.plate) {
            where[db_opt.Op.or] = [
                { '$main_vehicle.plate$': { [db_opt.Op.like]: `%${search_object.plate}%` } },
                { '$behind_vehicle.plate$': { [db_opt.Op.like]: `%${search_object.plate}%` } },
            ];
        }
        let include = this.trade_order_include(company);
        let orders = await sq.models.trade_order.findAll({
            where: where,
            include: include,
            order: [['id', 'DESC']],
            limit: 20,
            offset: search_object.pageNo * 20,
        });
        const formatted_orders = orders.map(this.format_trade_order);
        const sale_company_ids = [...new Set(formatted_orders
            .filter(order => order.running && !order.plan_id)
            .map(order => order.contract.company.id))];
        let link_contracts = [];
        if (sale_company_ids.length > 0) {
            link_contracts = await sq.models.contract.findAll({
                where: {
                    buyCompanyId: company.id,
                    saleCompanyId: { [db_opt.Op.in]: sale_company_ids },
                },
                attributes: ['id', 'saleCompanyId'],
            });
        }
        const linkable_company_ids = new Set(link_contracts.map(contract => contract.saleCompanyId));
        formatted_orders.forEach(order => {
            order.can_link = !!(order.running && !order.plan_id && linkable_company_ids.has(order.contract.company.id));
        });
        return {
            orders: formatted_orders,
            total: await sq.models.trade_order.count({ where: where, include: include }),
        };
    },
    driver_trade_order_search: async function (open_id, search_object) {
        let sq = db_opt.get_sq();
        let driver = await sq.models.driver.findOne({ where: { open_id: open_id } });
        if (!driver) {
            throw { err_msg: '司机不存在' };
        }
        let where = {};
        if (search_object.running !== undefined) {
            where.running = search_object.running;
        }
        let include = this.trade_order_include();
        let orders = await driver.getTrade_orders({
            where: where,
            include: include,
            order: [['id', 'DESC']],
            limit: 20,
            offset: search_object.pageNo * 20,
        });
        return {
            orders: orders.map(this.format_trade_order),
            total: await driver.countTrade_orders({ where: where, include: include }),
        };
    },
    driver_trade_order_finish: async function (open_id, trade_order_id, count, finish_info) {
        let sq = db_opt.get_sq();
        let driver = await sq.models.driver.findOne({ where: { open_id: open_id } });
        if (!driver) {
            throw { err_msg: '司机不存在' };
        }
        let orders = await driver.getTrade_orders({ where: { id: trade_order_id } });
        if (orders.length !== 1) {
            throw { err_msg: '订单不存在或无权限操作' };
        }
        await this.trade_order_finish(trade_order_id, count, driver.name, undefined, finish_info);
    },
};