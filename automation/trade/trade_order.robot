*** Settings ***
Resource  trade.resource

Suite Setup  Prepare Trade Order Test Environment
Suite Teardown  Clean Up Trade Order Test Environment
Test Teardown  Run Keywords  Trade Contract Reset  AND  Linked Purchase Reset

*** Keywords ***
Prepare Trade Order Test Environment
    Prepare Trade Test Environment
    DB Connect
    Execute Sql String  insert into vehicle (plate, is_behind, createdAt, updatedAt) values ('trade_order_main_a', 0, now(), now()), ('trade_order_behind_a', 1, now(), now()), ('trade_order_main_b', 0, now(), now()), ('trade_order_behind_b', 1, now(), now())
    Execute Sql String  insert into driver (name, phone, id_card, open_id, createdAt, updatedAt) values ('trade_order_driver_a', '19912001001', 'trade_order_id_card_a', 'trade_order_open_id_a', now(), now()), ('trade_order_driver_b', '19912001002', 'trade_order_id_card_b', 'trade_order_open_id_b', now(), now())
    ${main_a}  Query  select id from vehicle where plate = 'trade_order_main_a'
    ${behind_a}  Query  select id from vehicle where plate = 'trade_order_behind_a'
    ${main_b}  Query  select id from vehicle where plate = 'trade_order_main_b'
    ${behind_b}  Query  select id from vehicle where plate = 'trade_order_behind_b'
    ${driver_a}  Query  select id from driver where phone = '19912001001'
    ${driver_b}  Query  select id from driver where phone = '19912001002'
    Disconnect From All Databases
    Set Suite Variable  ${trade_main_vehicle_a_id}  ${main_a}[0][0]
    Set Suite Variable  ${trade_behind_vehicle_a_id}  ${behind_a}[0][0]
    Set Suite Variable  ${trade_main_vehicle_b_id}  ${main_b}[0][0]
    Set Suite Variable  ${trade_behind_vehicle_b_id}  ${behind_b}[0][0]
    Set Suite Variable  ${trade_driver_a_id}  ${driver_a}[0][0]
    Set Suite Variable  ${trade_driver_b_id}  ${driver_b}[0][0]

Clean Up Trade Order Test Environment
    Trade Contract Reset
    Linked Purchase Reset
    RBAC reset
    Company Reset
    DB Connect
    Execute Sql String  delete from vehicle where plate like 'trade_order_%'
    Execute Sql String  delete from driver where phone in ('19912001001', '19912001002')
    Disconnect From All Databases

Linked Purchase Reset
    Clear Table  archive_plan
    Clear Table  plan_history
    Clear Table  balance_history
    Clear Table  plan
    Clear Table  user_contract
    Clear Table  contract_stuff
    Clear Table  contract
    Clear Table  stuff

Prepare Normal Contract For Trade Link
    Add Module To Company  ${trade_other_company}[id]  stuff
    Add Module To Company  ${trade_other_company}[id]  sale_management
    Add Module To Company  ${trade_other_company}[id]  scale
    Add Module To User  ${trade_other_admin_token}  19912000002  stuff
    Add Module To User  ${trade_other_admin_token}  19912000002  sale_management
    Add Module To User  ${trade_other_admin_token}  19912000002  scale
    ${stuff_req}  Create Dictionary  name=trade_linked_normal_stuff  comment=关联采购物料  expect_count=${20}  delay_days=${1}
    ${normal_stuff}  Req to Server  /stuff/fetch  ${trade_other_admin_token}  ${stuff_req}
    ${contract_req}  Create Dictionary  customer_id=${trade_company}[id]  begin_time=2026-01-01  end_time=2026-12-31  number=TRADE-LINK-001
    ${normal_contract}  Req to Server  /sale_management/contract_make  ${trade_other_admin_token}  ${contract_req}
    ${add_stuff_req}  Create Dictionary  contract_id=${normal_contract}[contract_id]  stuff_id=${normal_stuff}[id]
    Req to Server  /sale_management/contract_add_stuff  ${trade_other_admin_token}  ${add_stuff_req}
    RETURN  ${normal_contract}[contract_id]  ${normal_stuff}[id]

Prepare Trade Order Contracts
    ${first_stuff}  Add Trade Stuff  trade_order_first_stuff
    Add Trade Contract  ${first_stuff}[id]  ${trade_other_company}[id]
    ${first_contracts}  Search Trade Contract
    ${second_stuff}  Add Trade Stuff  trade_order_second_stuff
    Add Trade Contract  ${second_stuff}[id]  ${trade_company}[id]
    ${second_contracts}  Search Trade Contract  stuffId=${second_stuff}[id]
    ${other_stuff}  Add Trade Stuff  trade_order_other_stuff  ${trade_other_admin_token}
    Add Trade Contract  ${other_stuff}[id]  ${trade_company}[id]  token=${trade_other_admin_token}
    ${other_contracts}  Search Trade Contract  ${trade_other_admin_token}
    RETURN  ${first_contracts}[0][id]  ${second_contracts}[0][id]  ${other_contracts}[0][id]

*** Test Cases ***
Create And Search Trade Orders
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${first}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${123.45}
    Should Be True  ${first}[id] > 0
    Should Be True  ${first}[running]
    Should Be Equal As Numbers  ${first}[unit_price]  123.45
    Should Be Equal As Numbers  ${first}[count]  0
    Should Be Equal As Numbers  ${first}[contract][id]  ${first_contract}
    Should Be Equal As Numbers  ${first}[main_vehicle][id]  ${trade_main_vehicle_a_id}
    Should Be Equal As Numbers  ${first}[behind_vehicle][id]  ${trade_behind_vehicle_a_id}
    Should Be Equal As Numbers  ${first}[driver][id]  ${trade_driver_a_id}
    ${second}  Create Trade Order  ${second_contract}  ${trade_main_vehicle_b_id}  ${trade_behind_vehicle_b_id}  ${trade_driver_b_id}
    ${main_plate_orders}  Search Trade Order  plate=trade_order_main_a
    Length Should Be  ${main_plate_orders}  1
    Should Be Equal As Numbers  ${main_plate_orders}[0][id]  ${first}[id]
    ${behind_plate_orders}  Search Trade Order  plate=trade_order_behind_a
    Length Should Be  ${behind_plate_orders}  1
    Should Be Equal As Numbers  ${behind_plate_orders}[0][id]  ${first}[id]
    ${contract_orders}  Search Trade Order  contract_id=${second_contract}
    Length Should Be  ${contract_orders}  1
    Should Be Equal As Numbers  ${contract_orders}[0][id]  ${second}[id]
    ${combined_orders}  Search Trade Order  plate=trade_order_main_a  contract_id=${second_contract}
    Length Should Be  ${combined_orders}  0

Require Trade Order Group And Isolate Between Companies
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${group}  Add Trade Order Group  隔离测试采销组合
    ${groups}  Search Trade Order Group
    Length Should Be  ${groups}  1
    Should Be Equal As Numbers  ${groups}[0][id]  ${group}[id]
    ${other_groups}  Search Trade Order Group  ${trade_other_admin_token}
    Length Should Be  ${other_groups}  0
    ${missing_group_req}  Create Dictionary  contract_id=${first_contract}  main_vehicle_id=${trade_main_vehicle_a_id}  behind_vehicle_id=${trade_behind_vehicle_a_id}  driver_id=${trade_driver_a_id}  unit_price=${100}
    ${missing_group_error}  Req to Server  /trade/trade_order_create  ${trade_admin_token}  ${missing_group_req}  exception=${True}
    Should Contain  ${missing_group_error}  group_id param missed
    ${permission_error}  Create Trade Order  ${other_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  token=${trade_other_admin_token}  group_id=${group}[id]  exception=${True}
    Should Contain  ${permission_error}  采销组合不存在或无权限操作

Delete Trade Order Group And Keep Existing Order Information
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${group}  Add Trade Order Group  待删除采销组合
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  group_id=${group}[id]
    ${permission_error}  Delete Trade Order Group  ${group}[id]  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${permission_error}  采销组合不存在或无权限操作
    ${resp}  Delete Trade Order Group  ${group}[id]
    Should Be True  ${resp}[result]
    ${groups}  Search Trade Order Group
    Length Should Be  ${groups}  0
    ${orders}  Search Trade Order  group_id=${group}[id]
    Length Should Be  ${orders}  1
    Should Be Equal As Numbers  ${orders}[0][id]  ${order}[id]
    Should Be Equal  ${orders}[0][group][name]  待删除采销组合
    ${create_error}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  group_id=${group}[id]  exception=${True}
    Should Contain  ${create_error}  采销组合不存在或无权限操作

Calculate Trade Order Group Profit After All Orders Settled
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${group}  Add Trade Order Group  利润测试采销组合
    ${buy_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${100}  group_id=${group}[id]
    ${sale_stuff}  Add Trade Stuff  trade_order_group_sale
    Add Trade Contract  ${sale_stuff}[id]  ${trade_other_company}[id]  is_buy=${False}
    ${sale_contracts}  Search Trade Contract  stuffId=${sale_stuff}[id]
    ${sale_order}  Create Trade Order  ${sale_contracts}[0][id]  ${trade_main_vehicle_b_id}  ${trade_behind_vehicle_b_id}  ${trade_driver_b_id}  unit_price=${200}  group_id=${group}[id]
    Finish Trade Order  ${buy_order}[id]  ${10}
    Finish Trade Order  ${sale_order}[id]  ${10}
    Settle Trade Orders  ${trade_other_company}[id]  ${True}
    ${groups}  Search Trade Order Group
    Length Should Be  ${groups}  1
    Should Not Be True  ${groups}[0][all_settled]
    Should Be Equal As Numbers  ${groups}[0][profit]  0
    Settle Trade Orders  ${trade_other_company}[id]  ${False}
    ${groups}  Search Trade Order Group
    Should Be True  ${groups}[0][all_settled]
    Should Be Equal As Numbers  ${groups}[0][order_count]  2
    Should Be Equal As Numbers  ${groups}[0][profit]  1000
    ${orders}  Search Trade Order  group_id=${group}[id]
    Length Should Be  ${orders}  2
    Should Be Equal As Numbers  ${orders}[0][group][id]  ${group}[id]

Change Trade Order Price And Record History Before Settlement
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${100}
    ${negative_error}  Change Trade Order Price  ${order}[id]  ${-1}  comment=无效单价  exception=${True}
    Should Contain  ${negative_error}  单价不能小于0
    ${reason_error}  Change Trade Order Price  ${order}[id]  ${120}  comment=${EMPTY}  exception=${True}
    Should Contain  ${reason_error}  请填写调价原因
    ${permission_error}  Change Trade Order Price  ${order}[id]  ${120}  comment=越权调价  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${permission_error}  订单不存在或无权限操作
    ${resp}  Change Trade Order Price  ${order}[id]  ${123.45}  comment=协商后调价
    Should Be True  ${resp}[result]
    ${orders}  Search Trade Order
    Length Should Be  ${orders}  1
    Should Be Equal As Numbers  ${orders}[0][unit_price]  123.45
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  2
    Should Contain  ${history}[1][action]  订单调价
    Should Contain  ${history}[1][action]  100.00
    Should Contain  ${history}[1][action]  123.45
    Should Contain  ${history}[1][action]  协商后调价
    Should Be Equal  ${history}[1][operator]  trade_admin_a
    Finish Trade Order  ${order}[id]  ${10}
    Change Trade Order Price  ${order}[id]  ${150}  comment=结算前调价
    ${summary}  Search Trade Settlement  company_id=${trade_other_company}[id]  is_buy=${True}
    Should Be Equal As Numbers  ${summary}[0][order_amount]  1500
    ${unsettled}  Get Unsettled Trade Orders  ${trade_other_company}[id]  ${True}
    Length Should Be  ${unsettled}  1
    Should Be Equal As Numbers  ${unsettled}[0][unit_price]  150
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  4
    Should Contain  ${history}[3][action]  123.45
    Should Contain  ${history}[3][action]  150.00
    Settle Trade Orders  ${trade_other_company}[id]  ${True}
    ${settled_error}  Change Trade Order Price  ${order}[id]  ${200}  comment=已结算调价验证  exception=${True}
    Should Contain  ${settled_error}  已结算订单不允许调价
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  5

Cancel Trade Order
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${resp}  Cancel Trade Order  ${order}[id]
    Should Be True  ${resp}[result]
    ${orders}  Search Trade Order  running=${False}
    Length Should Be  ${orders}  1
    Should Not Be True  ${orders}[0][running]
    Should Be Equal As Numbers  ${orders}[0][count]  0
    ${error}  Cancel Trade Order  ${order}[id]  exception=${True}
    Should Contain  ${error}  订单已结束

Finish Trade Order As Company User
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${resp}  Finish Trade Order  ${order}[id]  ${32.5}
    Should Be True  ${resp}[result]
    ${orders}  Search Trade Order  running=${False}
    Length Should Be  ${orders}  1
    Should Not Be True  ${orders}[0][running]
    Should Be Equal As Numbers  ${orders}[0][count]  32.5
    Should Not Be Empty  ${orders}[0][load_date]
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  2
    Should Be Equal  ${history}[0][action]  创建订单
    Should Be Equal  ${history}[1][action]  完成订单
    Should Be Equal  ${history}[1][attachment]  /uploads/trade_order.jpg
    Should Be Equal As Numbers  ${history}[1][lat]  39.9042
    Should Be Equal As Numbers  ${history}[1][lon]  116.4074
    ${error}  Finish Trade Order  ${order}[id]  ${30}  exception=${True}
    Should Contain  ${error}  订单已结束

Driver Query And Finish Own Trade Order
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${own_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${other_order}  Create Trade Order  ${second_contract}  ${trade_main_vehicle_b_id}  ${trade_behind_vehicle_b_id}  ${trade_driver_b_id}
    ${driver_orders}  Driver Search Trade Order  trade_order_open_id_a
    Length Should Be  ${driver_orders}  1
    Should Be Equal As Numbers  ${driver_orders}[0][id]  ${own_order}[id]
    ${error}  Driver Finish Trade Order  trade_order_open_id_b  ${own_order}[id]  ${30}  exception=${True}
    Should Contain  ${error}  无权限
    ${resp}  Driver Finish Trade Order  trade_order_open_id_a  ${own_order}[id]  ${31.5}
    Should Be True  ${resp}[result]
    ${running_orders}  Driver Search Trade Order  trade_order_open_id_a  running=${True}
    Length Should Be  ${running_orders}  0
    ${finished_orders}  Driver Search Trade Order  trade_order_open_id_a  running=${False}
    Length Should Be  ${finished_orders}  1
    Should Be Equal As Numbers  ${finished_orders}[0][count]  31.5
    ${history}  Get Trade Order History  ${own_order}[id]
    Length Should Be  ${history}  2
    Should Be Equal  ${history}[1][attachment]  /uploads/driver_trade_order.jpg
    Should Be Equal As Numbers  ${history}[1][lat]  31.2304
    Should Be Equal As Numbers  ${history}[1][lon]  121.4737

Require Attachment And Location When Finishing Trade Order
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${empty_attachment_error}  Finish Trade Order  ${order}[id]  ${30}  exception=${True}  attachment=${EMPTY}
    Should Contain  ${empty_attachment_error}  请上传图片附件
    ${invalid_lat_error}  Finish Trade Order  ${order}[id]  ${30}  exception=${True}  lat=${91}
    Should Contain  ${invalid_lat_error}  纬度
    ${invalid_lon_error}  Finish Trade Order  ${order}[id]  ${30}  exception=${True}  lon=${181}
    Should Contain  ${invalid_lon_error}  经度
    ${missing_location_req}  Create Dictionary  id=${order}[id]  count=${30}  attachment=/uploads/trade_order.jpg
    ${missing_location_error}  Req to Server  /trade/trade_order_finish  ${trade_admin_token}  ${missing_location_req}  exception=${True}
    Should Contain  ${missing_location_error}  lat param missed
    ${orders}  Search Trade Order  running=${True}
    Length Should Be  ${orders}  1

Isolate Trade Orders Between Companies
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${create_error}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${create_error}  无权限
    ${cancel_error}  Cancel Trade Order  ${order}[id]  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${cancel_error}  无权限
    ${finish_error}  Finish Trade Order  ${order}[id]  ${30}  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${finish_error}  无权限
    ${history_error}  Get Trade Order History  ${order}[id]  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${history_error}  无权限
    ${other_orders}  Search Trade Order  ${trade_other_admin_token}
    Length Should Be  ${other_orders}  0
    ${own_orders}  Search Trade Order
    Length Should Be  ${own_orders}  1
    Should Be True  ${own_orders}[0][running]

Enforce Trade Order RBAC
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${user_token}  New User Login  19912001003  ${trade_company}[name]  trade_order_read_only_user
    ${empty}  Create Dictionary
    No Permission Req to Server  /trade/trade_order_search  ${user_token}  ${empty}
    ${create_req}  Create Dictionary  group_id=${order}[group][id]  contract_id=${first_contract}  main_vehicle_id=${trade_main_vehicle_a_id}  behind_vehicle_id=${trade_behind_vehicle_a_id}  driver_id=${trade_driver_a_id}  unit_price=${100}
    No Permission Req to Server  /trade/trade_order_create  ${user_token}  ${create_req}
    ${change_price_req}  Create Dictionary  id=${order}[id]  unit_price=${120}  comment=权限验证
    No Permission Req to Server  /trade/trade_order_change_price  ${user_token}  ${change_price_req}
    ${delete_group_req}  Create Dictionary  id=${order}[group][id]
    No Permission Req to Server  /trade/trade_order_group_delete  ${user_token}  ${delete_group_req}
    Add Module To User  ${trade_admin_token}  19912001003  trade  ${True}
    ${orders}  Search Trade Order  ${user_token}
    Length Should Be  ${orders}  1
    ${history_req}  Create Dictionary  id=${order}[id]
    ${history}  Req to Server  /trade/trade_order_history  ${user_token}  ${history_req}
    Length Should Be  ${history}[history_nodes]  1
    No Permission Req to Server  /trade/trade_order_create  ${user_token}  ${create_req}
    No Permission Req to Server  /trade/trade_order_change_price  ${user_token}  ${change_price_req}
    No Permission Req to Server  /trade/trade_order_group_delete  ${user_token}  ${delete_group_req}
    ${cancel_req}  Create Dictionary  id=${order}[id]
    No Permission Req to Server  /trade/trade_order_cancel  ${user_token}  ${cancel_req}
    ${finish_req}  Create Dictionary  id=${order}[id]  count=${30}  attachment=/uploads/trade_order.jpg  lat=${39.9042}  lon=${116.4074}
    No Permission Req to Server  /trade/trade_order_finish  ${user_token}  ${finish_req}

Settle Completed Non Zero Buy Trade Orders
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${first_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${second_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_b_id}  ${trade_behind_vehicle_b_id}  ${trade_driver_b_id}  unit_price=${200}
    ${running_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    Finish Trade Order  ${first_order}[id]  ${10}
    Finish Trade Order  ${second_order}[id]  ${5}
    ${charge}  Charge Trade Balance  ${first_contract}  ${500}  采购预付款
    Should Be Equal As Numbers  ${charge}[balance]  500
    ${summary}  Search Trade Settlement  company_id=${trade_other_company}[id]  is_buy=${True}
    Length Should Be  ${summary}  1
    Should Be Equal As Numbers  ${summary}[0][order_count]  2
    Should Be Equal As Numbers  ${summary}[0][order_amount]  2000
    Should Be Equal As Numbers  ${summary}[0][balance]  500
    ${unsettled}  Get Unsettled Trade Orders  ${trade_other_company}[id]  ${True}
    Length Should Be  ${unsettled}  2
    ${settled}  Settle Trade Orders  ${trade_other_company}[id]  ${True}
    Should Be Equal As Numbers  ${settled}[order_count]  2
    Should Be Equal As Numbers  ${settled}[amount]  2000
    Should Be Equal As Numbers  ${settled}[balance]  -1500
    ${finished_orders}  Search Trade Order  contract_id=${first_contract}  running=${False}
    Length Should Be  ${finished_orders}  2
    Should Be True  ${finished_orders}[0][is_settled]
    Should Be True  ${finished_orders}[1][is_settled]
    ${remaining}  Get Unsettled Trade Orders  ${trade_other_company}[id]  ${True}
    Length Should Be  ${remaining}  0
    ${duplicate_error}  Settle Trade Orders  ${trade_other_company}[id]  ${True}  exception=${True}
    Should Contain  ${duplicate_error}  没有待结算订单
    ${history}  Get Trade Balance History  ${trade_other_company}[id]  ${True}
    Length Should Be  ${history}  2
    Should Be Equal As Numbers  ${history}[0][balance_before]  500
    Should Be Equal As Numbers  ${history}[0][amount]  -2000
    Should Be Equal As Numbers  ${history}[0][balance_after]  -1500
    Should Contain  ${history}[0][reason]  订单结算
    Should Be Equal As Numbers  ${history}[1][balance_before]  0
    Should Be Equal As Numbers  ${history}[1][amount]  500
    Should Contain  ${history}[1][reason]  预付：采购预付款

Calculate Expected Amount For Unsettled And Uncancelled Trade Orders
    ${stuff}  Add Trade Stuff  trade_order_expected_amount  expect_load=${12.5}
    Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]
    ${contracts}  Search Trade Contract  stuffId=${stuff}[id]
    ${contract}  Set Variable  ${contracts}[0][id]
    ${running_order}  Create Trade Order  ${contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${100}
    ${finished_order}  Create Trade Order  ${contract}  ${trade_main_vehicle_b_id}  ${trade_behind_vehicle_b_id}  ${trade_driver_b_id}  unit_price=${200}
    ${cancelled_order}  Create Trade Order  ${contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${300}
    Finish Trade Order  ${finished_order}[id]  ${7}
    Cancel Trade Order  ${cancelled_order}[id]
    ${summary}  Search Trade Settlement  company_id=${trade_other_company}[id]  is_buy=${True}
    Length Should Be  ${summary}  1
    Should Be Equal As Numbers  ${summary}[0][expected_amount]  3750
    Should Be Equal As Numbers  ${summary}[0][order_count]  1
    Should Be Equal As Numbers  ${summary}[0][order_amount]  1400
    Settle Trade Orders  ${trade_other_company}[id]  ${True}
    ${summary}  Search Trade Settlement  company_id=${trade_other_company}[id]  is_buy=${True}
    Should Be Equal As Numbers  ${summary}[0][expected_amount]  1250
    Should Be Equal As Numbers  ${summary}[0][order_count]  0
    ${sale_stuff}  Add Trade Stuff  trade_order_sale_expected_amount  expect_load=${8.25}
    Add Trade Contract  ${sale_stuff}[id]  ${trade_other_company}[id]  is_buy=${False}
    ${sale_contracts}  Search Trade Contract  stuffId=${sale_stuff}[id]
    Create Trade Order  ${sale_contracts}[0][id]  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${50}
    ${sale_summary}  Search Trade Settlement  company_id=${trade_other_company}[id]  is_buy=${False}
    Should Be Equal As Numbers  ${sale_summary}[0][expected_amount]  412.5

Settle Sale Orders And Record Advance Receipt
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${sale_stuff}  Add Trade Stuff  trade_order_sale_settlement
    Add Trade Contract  ${sale_stuff}[id]  ${trade_other_company}[id]  is_buy=${False}
    ${sale_contracts}  Search Trade Contract  stuffId=${sale_stuff}[id]
    ${sale_contract}  Set Variable  ${sale_contracts}[0][id]
    ${order}  Create Trade Order  ${sale_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}  unit_price=${50}
    Finish Trade Order  ${order}[id]  ${8}
    ${receipt}  Charge Trade Balance  ${sale_contract}  ${100}  销售预收款
    Should Be Equal As Numbers  ${receipt}[balance]  -100
    ${settled}  Settle Trade Orders  ${trade_other_company}[id]  ${False}
    Should Be Equal As Numbers  ${settled}[amount]  400
    Should Be Equal As Numbers  ${settled}[balance]  300
    ${history}  Get Trade Balance History  ${trade_other_company}[id]  ${False}
    Length Should Be  ${history}  2
    Should Be Equal As Numbers  ${history}[0][balance_before]  -100
    Should Be Equal As Numbers  ${history}[0][amount]  400
    Should Be Equal As Numbers  ${history}[0][balance_after]  300
    Should Be Equal As Numbers  ${history}[1][amount]  -100
    Should Contain  ${history}[1][reason]  预收：销售预收款

Validate Trade Settlement Permission And Input
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${zero_error}  Charge Trade Balance  ${first_contract}  ${0}  无效金额  exception=${True}
    Should Contain  ${zero_error}  金额必须大于0
    ${reason_error}  Charge Trade Balance  ${first_contract}  ${100}  ${EMPTY}  exception=${True}
    Should Contain  ${reason_error}  请填写理由
    ${permission_error}  Charge Trade Balance  ${first_contract}  ${100}  越权操作  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${permission_error}  无权限
    ${settle_error}  Settle Trade Orders  ${trade_other_company}[id]  ${True}  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${settle_error}  无权限
    ${other_summary}  Search Trade Settlement  ${trade_other_admin_token}
    Length Should Be  ${other_summary}  1
    Should Be Equal As Numbers  ${other_summary}[0][company][id]  ${trade_company}[id]
    Length Should Be  ${other_summary}[0][contracts]  1
    Should Be Equal As Numbers  ${other_summary}[0][contracts][0][id]  ${other_contract}
    ${other_history}  Get Trade Balance History  ${trade_other_company}[id]  ${True}  token=${trade_other_admin_token}
    Length Should Be  ${other_history}  0


Linked Purchase Plan Completes Trade Order After Delivery
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${empty_options}  Get Trade Order Link Contracts  ${first_contract}
    Length Should Be  ${empty_options}  0
    ${normal_contract_id}  ${normal_stuff_id}  Prepare Normal Contract For Trade Link
    ${normal_contract}  Create Dictionary  contract_id=${normal_contract_id}
    ${normal_stuff}  Create Dictionary  id=${normal_stuff_id}
    ${options}  Get Trade Order Link Contracts  ${first_contract}
    Length Should Be  ${options}  1
    Should Be Equal As Numbers  ${options}[0][id]  ${normal_contract}[contract_id]
    Should Be Equal As Numbers  ${options}[0][stuff][0][id]  ${normal_stuff}[id]
    ${permission_error}  Get Trade Order Link Contracts  ${first_contract}  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${permission_error}  无权限
    ${unlinked_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${unlinked_orders}  Search Trade Order  running=${True}
    Length Should Be  ${unlinked_orders}  1
    Should Be True  ${unlinked_orders}[0][can_link]
    ${link_req}  Create Dictionary  id=${unlinked_order}[id]  link_contract_id=${normal_contract}[contract_id]  link_stuff_id=${normal_stuff}[id]  link_plan_time=2026-12-06  use_for=气化  drop_address=浙江省-杭州市-西湖区  comment=关联订单备注
    ${order}  Req to Server  /trade/trade_order_link  ${trade_admin_token}  ${link_req}
    Should Be True  ${order}[plan_id] > 0
    ${linked_orders}  Search Trade Order  running=${True}
    Length Should Be  ${linked_orders}  1
    Should Not Be True  ${linked_orders}[0][can_link]
    Should Be Equal As Numbers  ${linked_orders}[0][unit_price]  0
    ${plan}  Get Trade Order Linked Plan  ${order}[id]
    Should Be Equal As Numbers  ${plan}[id]  ${order}[plan_id]
    Should Be Equal  ${plan}[plan_time]  2026-12-06
    Should Be Equal  ${plan}[use_for]  气化
    Should Be Equal  ${plan}[drop_address]  浙江省-杭州市-西湖区
    Should Be Equal  ${plan}[comment]  关联订单备注
    Should Be Equal As Numbers  ${plan}[company][id]  ${trade_company}[id]
    Should Be Equal As Numbers  ${plan}[stuff][company][id]  ${trade_other_company}[id]
    Should Be Equal As Numbers  ${plan}[status]  0
    ${plan_req}  Create Dictionary  plan_id=${plan}[id]
    Req to Server  /sale_management/order_sale_confirm  ${trade_other_admin_token}  ${plan_req}
    DB Connect
    Execute Sql String  update company set pos_lat = 30.123456789, pos_lon = 120.987654321 where id = ${trade_other_company}[id]
    Disconnect From All Databases
    ${deliver_req}  Create Dictionary  plan_id=${plan}[id]  count=${20}  p_weight=${10}  m_weight=${30}
    Req to Server  /scale/deliver  ${trade_other_admin_token}  ${deliver_req}
    ${orders}  Search Trade Order  running=${False}
    Length Should Be  ${orders}  1
    Should Not Be True  ${orders}[0][running]
    Should Be Equal As Numbers  ${orders}[0][count]  20
    Should Not Be Empty  ${orders}[0][load_date]
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  4
    Should Contain  ${history}[1][action]  关联采购计划
    Should Contain  ${history}[2][action]  订单调价
    Should Be Equal  ${history}[3][action]  完成订单
    Should Match Regexp  ${history}[3][attachment]  ^/uploads/ticket_.*\\.png$
    Should Be Equal As Numbers  ${history}[3][lat]  30.123456789
    Should Be Equal As Numbers  ${history}[3][lon]  120.987654321
    ${delivered_plan}  Get Trade Order Linked Plan  ${order}[id]
    Should Be Equal As Numbers  ${delivered_plan}[status]  3
    DB Connect
    Execute Sql String  update company set change_finished_order_price_switch = 1 where id = ${trade_other_company}[id]
    Disconnect From All Databases
    ${plan_id_str}  Convert To String  ${plan}[id]
    ${change_price_req}  Create Dictionary  unit_price=${150}  plan_id=${plan_id_str}  comment=出厂后调价
    Req to Server  /stuff/change_price_by_plan  ${trade_other_admin_token}  ${change_price_req}
    ${changed_orders}  Search Trade Order  running=${False}
    Should Be Equal As Numbers  ${changed_orders}[0][unit_price]  150
    Should Be Equal As Numbers  ${changed_orders}[0][count]  20
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  7
    Should Contain  ${history}[4][action]  关联采购计划回退出厂
    Should Contain  ${history}[5][action]  订单调价
    Should Contain  ${history}[5][action]  150.00
    Should Be Equal  ${history}[6][action]  重新出厂完成订单
    Should Match Regexp  ${history}[6][attachment]  ^/uploads/ticket_.*\\.png$
    Settle Trade Orders  ${trade_other_company}[id]  ${True}
    ${settled_price_req}  Create Dictionary  unit_price=${180}  plan_id=${plan_id_str}  comment=结算后普通订单调价
    Req to Server  /stuff/change_price_by_plan  ${trade_other_admin_token}  ${settled_price_req}
    ${settled_orders}  Search Trade Order  running=${False}
    Should Be True  ${settled_orders}[0][is_settled]
    Should Be Equal As Numbers  ${settled_orders}[0][unit_price]  150
    ${settled_history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${settled_history}  8
    ${finish_error}  Finish Trade Order  ${order}[id]  ${20}  exception=${True}
    Should Contain  ${finish_error}  订单已结束


Linked Plan Prices Synchronize To Unsettled Trade Order
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${normal_contract_id}  ${normal_stuff_id}  Prepare Normal Contract For Trade Link
    ${unlinked_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${link_req}  Create Dictionary  id=${unlinked_order}[id]  link_contract_id=${normal_contract_id}  link_stuff_id=${normal_stuff_id}  link_plan_time=2026-12-06  use_for=气化  drop_address=浙江省-杭州市-西湖区  comment=关联订单备注
    ${order}  Req to Server  /trade/trade_order_link  ${trade_admin_token}  ${link_req}
    Should Be Equal As Numbers  ${order}[unit_price]  0
    ${manual_price_error}  Change Trade Order Price  ${order}[id]  ${110}  comment=关联订单单独调价  exception=${True}
    Should Contain  ${manual_price_error}  不能单独调价
    ${plan_id_str}  Convert To String  ${order}[plan_id]
    ${direct_price_req}  Create Dictionary  unit_price=${120}  plan_id=${plan_id_str}  comment=普通订单直接调价
    Req to Server  /stuff/change_price_by_plan  ${trade_other_admin_token}  ${direct_price_req}
    ${direct_orders}  Search Trade Order  running=${True}
    Should Be Equal As Numbers  ${direct_orders}[0][unit_price]  120
    ${stuff_price_req}  Create Dictionary  stuff_id=${normal_stuff_id}  price=${130}  to_plan=${True}  comment=物料价格同步计划
    Req to Server  /stuff/change_price  ${trade_other_admin_token}  ${stuff_price_req}
    ${stuff_orders}  Search Trade Order  running=${True}
    Should Be Equal As Numbers  ${stuff_orders}[0][unit_price]  130
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  5
    Should Contain  ${history}[2][action]  100.00
    Should Contain  ${history}[2][action]  0.00
    Should Contain  ${history}[3][action]  120.00
    Should Contain  ${history}[4][action]  130.00

Abnormal Plan Close Unlinks And Trade Cancel Closes Plan First
    ${first_contract}  ${second_contract}  ${other_contract}  Prepare Trade Order Contracts
    ${normal_contract_id}  ${normal_stuff_id}  Prepare Normal Contract For Trade Link
    ${unlinked_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_a_id}  ${trade_behind_vehicle_a_id}  ${trade_driver_a_id}
    ${link_req}  Create Dictionary  id=${unlinked_order}[id]  link_contract_id=${normal_contract_id}  link_stuff_id=${normal_stuff_id}  link_plan_time=2026-12-06  use_for=气化  drop_address=浙江省-杭州市-西湖区  comment=关联订单备注
    ${order}  Req to Server  /trade/trade_order_link  ${trade_admin_token}  ${link_req}
    ${plan_req}  Create Dictionary  plan_id=${order}[plan_id]
    Req to Server  /sale_management/order_sale_confirm  ${trade_other_admin_token}  ${plan_req}
    DB Connect
    Execute Sql String  update plan set enter_time = now() where id = ${order}[plan_id]
    Disconnect From All Databases
    ${cancel_error}  Cancel Trade Order  ${order}[id]  exception=${True}
    Should Contain  ${cancel_error}  已进厂,无法关闭
    ${running_orders}  Search Trade Order  running=${True}
    Length Should Be  ${running_orders}  1
    Should Be Equal As Numbers  ${running_orders}[0][plan_id]  ${order}[plan_id]
    DB Connect
    Execute Sql String  update plan set enter_time = null where id = ${order}[plan_id]
    Disconnect From All Databases
    Req to Server  /sale_management/close  ${trade_other_admin_token}  ${plan_req}
    ${unlinked_orders}  Search Trade Order  running=${True}
    Should Be True  ${unlinked_orders}[0][can_link]
    Dictionary Should Not Contain Key  ${unlinked_orders}[0]  plan_id
    ${history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${history}  4
    Should Contain  ${history}[3][action]  非正常关闭
    Should Contain  ${history}[3][action]  解除关联
    ${cancel_resp}  Cancel Trade Order  ${order}[id]
    Should Be True  ${cancel_resp}[result]
    ${cancelled_history}  Get Trade Order History  ${order}[id]
    Length Should Be  ${cancelled_history}  5
    Should Be Equal  ${cancelled_history}[4][action]  取消订单
    ${second_order}  Create Trade Order  ${first_contract}  ${trade_main_vehicle_b_id}  ${trade_behind_vehicle_b_id}  ${trade_driver_b_id}
    ${second_link_req}  Create Dictionary  id=${second_order}[id]  link_contract_id=${normal_contract_id}  link_stuff_id=${normal_stuff_id}  link_plan_time=2026-12-06  use_for=气化  drop_address=浙江省-杭州市-西湖区  comment=关联订单备注
    ${second_linked}  Req to Server  /trade/trade_order_link  ${trade_admin_token}  ${second_link_req}
    ${second_cancel}  Cancel Trade Order  ${second_order}[id]
    Should Be True  ${second_cancel}[result]
    ${second_plan_req}  Create Dictionary  plan_id=${second_linked}[plan_id]
    ${second_plan_resp}  Req to Server  /sale_management/get_order_by_id  ${trade_other_admin_token}  ${second_plan_req}
    Should Be Equal As Numbers  ${second_plan_resp}[plan][status]  3
    Should Be True  ${second_plan_resp}[plan][manual_close]
    ${second_history}  Get Trade Order History  ${second_order}[id]
    Should Contain  ${second_history}[3][action]  解除关联
    Should Be Equal  ${second_history}[4][action]  取消订单
