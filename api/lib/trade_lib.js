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
    }
};