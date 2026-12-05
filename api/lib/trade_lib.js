const db_opt = require('../db_opt');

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
};