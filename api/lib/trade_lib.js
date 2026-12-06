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
    get_trade_contract: async function (contract_id, company) {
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
        });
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
        return order;
    },
    get_trade_order: async function (trade_order_id, company) {
        let sq = db_opt.get_sq();
        return await sq.models.trade_order.findOne({
            where: { id: trade_order_id },
            include: this.trade_order_include(company),
        });
    },
    trade_order_create: async function (trade_order_req, operator, company) {
        let sq = db_opt.get_sq();
        if (trade_order_req.unit_price < 0) {
            throw { err_msg: '单价不能小于0' };
        }
        let contract = await this.get_trade_contract(trade_order_req.contract_id, company);
        let mv = await sq.models.vehicle.findByPk(trade_order_req.main_vehicle_id);
        let bv = await sq.models.vehicle.findByPk(trade_order_req.behind_vehicle_id);
        let driver = await sq.models.driver.findByPk(trade_order_req.driver_id);
        if (!contract) {
            throw { err_msg: '合同不存在或无权限操作' };
        }
        if (!contract.is_enabled) {
            throw { err_msg: '合同未启用' };
        }
        if (!mv || !bv || !driver) {
            throw { err_msg: '车辆或司机不存在' };
        }
        let ret = await sq.models.trade_order.create({
            tradeContractId: trade_order_req.contract_id,
            mainVehicleId: trade_order_req.main_vehicle_id,
            behindVehicleId: trade_order_req.behind_vehicle_id,
            driverId: trade_order_req.driver_id,
            unit_price: trade_order_req.unit_price,
            running: true,
        });
        await ret.createTrade_history_node({
            action: '创建订单',
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统'
        });
        return this.format_trade_order(await this.get_trade_order(ret.id));
    },
    trade_order_cancel: async function (trade_order_id, operator, company) {
        let order = await this.get_trade_order(trade_order_id, company);
        if (!order) {
            throw { err_msg: '订单不存在或无权限操作' };
        }
        if (!order.running) {
            throw { err_msg: '订单已结束' };
        }
        order.running = false;
        order.count = 0;
        await order.save();
        await order.createTrade_history_node({
            action: '取消订单',
            timestamp: moment().format('YYYY-MM-DD HH:mm:ss'),
            operator: operator || '系统'
        });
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
        return {
            orders: orders.map(this.format_trade_order),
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